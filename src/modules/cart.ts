import { and, eq, sql } from "drizzle-orm";
import { db, type Q } from "@/db";
import { cartItems, carts, deliveryMethods, products, taxCategories, variants } from "@/db/schema";
import { fail } from "@/lib/core";
import { available, currentPrice, eligiblePromos } from "./catalog";
import { calculate } from "./pricing";

export async function cartView(q: Q, cartId: string, deliveryId?: string) {
  const [cart] = await q.select().from(carts).where(eq(carts.id, cartId));
  const rows = await q.select({
    variantId: variants.id, sku: variants.sku, variant: variants.name, product: products.name, slug: products.slug, image: products.image, categoryId: products.categoryId,
    taxRateBps: taxCategories.rateBps, qty: cartItems.qty, seenPrice: cartItems.seenPrice, price: currentPrice, available, sellable: sql<boolean>`"variants"."active" and "products"."status" = 'published'`,
  }).from(cartItems).innerJoin(variants, eq(variants.id, cartItems.variantId)).innerJoin(products, eq(products.id, variants.productId)).innerJoin(taxCategories, eq(taxCategories.id, products.taxCategoryId))
    .where(eq(cartItems.cartId, cartId)).orderBy(products.name, variants.sku);
  const items = rows.map((r) => ({ ...r, unitPrice: r.price ?? 0, problem: !r.sellable || r.price === null ? "No longer sold. Remove it to continue" : r.available <= 0 ? "Out of stock. Remove it to continue" : r.available < r.qty ? `Only ${r.available} left. Lower the quantity to continue` : null }));
  const promos = await eligiblePromos(q, cart?.coupon ?? null);
  const methods = await q.select().from(deliveryMethods).where(eq(deliveryMethods.active, true)).orderBy(deliveryMethods.price);
  const delivery = methods.find((m) => m.id === deliveryId);
  const totals = calculate(items, promos, delivery);
  const couponApplied = !!cart?.coupon && promos.some((p) => p.code === cart.coupon && p.id === totals.promo?.id);
  return { cart, items, methods, delivery, totals, promos, couponApplied };
}
export async function setItem(cartId: string, variantId: string, qty: number, mode: "add" | "set") {
  if (!Number.isInteger(qty) || qty < 0 || qty > 99) fail("Choose a quantity from 1 to 99");
  await db.transaction(async (tx) => {
    await tx.select().from(carts).where(eq(carts.id, cartId)).for("update");
    const where = and(eq(cartItems.cartId, cartId), eq(cartItems.variantId, variantId));
    if (qty === 0) { await tx.delete(cartItems).where(where); return; }
    const [v] = await tx.select({ price: currentPrice, available, status: products.status, active: variants.active }).from(variants).innerJoin(products, eq(products.id, variants.productId)).where(eq(variants.id, variantId));
    if (!v || v.status !== "published" || !v.active || v.price === null) return fail("This item is no longer sold");
    const [cur] = await tx.select().from(cartItems).where(where);
    const next = mode === "add" ? (cur?.qty ?? 0) + qty : qty;
    if (next > 99) fail("Choose a quantity from 1 to 99");
    if (next > v.available) fail(v.available > 0 ? `Only ${v.available} in stock` : "This item is out of stock");
    await tx.insert(cartItems).values({ cartId, variantId, qty: next, seenPrice: v.price }).onConflictDoUpdate({ target: [cartItems.cartId, cartItems.variantId], set: { qty: next, seenPrice: v.price } });
  });
}
/** After sign-in: guest quantities are added to the customer's saved cart. */
export async function mergeCart(guestId: string, userId: string) {
  return db.transaction(async (tx) => {
    const [guest] = await tx.select().from(carts).where(eq(carts.id, guestId)).for("update");
    if (!guest || guest.userId) return;
    const [own] = await tx.select().from(carts).where(eq(carts.userId, userId)).for("update");
    if (!own) { await tx.update(carts).set({ userId, tokenHash: null }).where(eq(carts.id, guestId)); return; }
    await tx.execute(sql`insert into cart_items (cart_id, variant_id, qty, seen_price) select ${own.id}, variant_id, qty, seen_price from cart_items where cart_id = ${guestId}
      on conflict (cart_id, variant_id) do update set qty = least(99, cart_items.qty + excluded.qty)`);
    if (guest.coupon && !own.coupon) await tx.update(carts).set({ coupon: guest.coupon }).where(eq(carts.id, own.id));
    await tx.delete(carts).where(eq(carts.id, guestId));
  });
}
