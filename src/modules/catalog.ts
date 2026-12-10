import { and, asc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { db, type Q, type Tx } from "@/db";
import { categories, prices, products, promotions, stockMovements, taxCategories, variants } from "@/db/schema";
import { fail, parseMoney, slugify, DomainError } from "@/lib/core";
import { audit, type Actor } from "./audit";
import { receiveStock } from "./inventory";

/** Only valid in queries that join "variants" with at least one other table, so columns stay qualified. */
export const currentPrice = sql<number | null>`(select p.amount from prices p where p.variant_id = "variants"."id" and p.effective_from <= now() order by p.effective_from desc, p.created_at desc limit 1)`.mapWith(Number);
export const available = sql<number>`coalesce((select sum(s.on_hand - s.reserved) from stock_levels s where s.variant_id = "variants"."id"), 0)`.mapWith(Number);

export async function listStorefront(f: { category?: string; brand?: string; q?: string; sort?: string; inStock?: boolean; min?: number; max?: number; page?: number }) {
  const like = f.q ? `%${f.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const order = { price: sql`min_price asc`, "price-desc": sql`min_price desc`, name: sql`name asc` }[f.sort ?? ""] ?? sql`created_at desc, name asc`;
  const having = [f.inStock && sql`sum(v.avail) > 0`, f.min && sql`min(v.price) >= ${f.min}`, f.max && sql`min(v.price) < ${f.max}`].filter((x) => !!x);
  const size = 12, page = Math.max(1, f.page || 1);
  const rows = await db.execute<{ slug: string; name: string; brand: string; image: string | null; category: string | null; category_slug: string | null; variant_id: string; min_price: string; variants: string; available: string; total: string }>(sql`
    with v as (
      select v.id, v.product_id, v.sku, (select p.amount from prices p where p.variant_id = v.id and p.effective_from <= now() order by p.effective_from desc, p.created_at desc limit 1) price,
        coalesce((select sum(on_hand - reserved) from stock_levels s where s.variant_id = v.id), 0) avail
      from variants v where v.active
    ), x as (
      select p.slug, p.name, p.brand, p.image, p.created_at, c.name category, c.slug category_slug, min(v.id::text) variant_id, min(v.price) min_price, count(*) variants, sum(v.avail) available
      from products p join v on v.product_id = p.id and v.price is not null left join categories c on c.id = p.category_id
      where p.status = 'published' ${f.category ? sql`and c.slug = ${f.category}` : sql``} ${f.brand ? sql`and p.brand = ${f.brand}` : sql``}
        ${like ? sql`and (p.name ilike ${like} or p.brand ilike ${like} or p.description ilike ${like} or exists (select 1 from variants w where w.product_id = p.id and w.sku ilike ${like}))` : sql``}
      group by p.id, c.id ${having.length ? sql`having ${sql.join(having, sql` and `)}` : sql``}
    ) select *, count(*) over () total from x order by ${order} limit ${size} offset ${(page - 1) * size}`);
  return { items: rows.map((r) => ({ slug: r.slug, name: r.name, brand: r.brand, image: r.image, category: r.category, categorySlug: r.category_slug, variantId: r.variant_id, minPrice: Number(r.min_price), variants: Number(r.variants), available: Number(r.available) })), total: Number(rows[0]?.total ?? 0), pages: Math.ceil(Number(rows[0]?.total ?? 0) / size), page };
}
/** The clearest photo for a category tile, used while that product is on sale. Otherwise the first photo is used. */
const COVERS = ["MBD-012", "COL-003", "CAS-003", "STR-006", "RAM-011", "SSD-005", "AUD-004", "CON-012", "CPU-010", "CAB-005", "STO-006", "NET-012", "PSU-009"].map((x) => `/products/photos/${x}.webp`);
/** Categories and brands that have something on sale. */
export const shopCategories = () => db.execute<{ slug: string; name: string; image: string | null; n: string }>(sql`select c.slug, c.name, coalesce(min(p.image) filter (where p.image in ${COVERS}), min(p.image)) image, count(*) n from categories c join products p on p.category_id = c.id and p.status = 'published' group by c.id order by c.name`);
/** Brands with the most products first. */
export const shopBrands = async (category?: string) => (await db.execute<{ brand: string }>(sql`select p.brand from products p left join categories c on c.id = p.category_id where p.status = 'published' and p.brand <> '' ${category ? sql`and c.slug = ${category}` : sql``} group by 1 order by count(*) desc, 1`)).map((r) => r.brand);
export async function getProduct(slug: string) {
  const [p] = await db.select().from(products).where(and(eq(products.slug, slug), eq(products.status, "published")));
  if (!p) return null;
  const vs = (await variantRows(db, p.id)).filter((v) => v.active && v.price !== null);
  return vs.length ? { ...p, variants: vs } : null;
}
export const variantRows = (q: Q, productId?: string) =>
  q.select({ id: variants.id, productId: variants.productId, sku: variants.sku, name: variants.name, product: products.name, active: variants.active, weightGrams: variants.weightGrams, reorderPoint: variants.reorderPoint, avgCost: variants.avgCost, price: currentPrice, available })
    .from(variants).innerJoin(products, eq(products.id, variants.productId)).where(productId ? eq(variants.productId, productId) : undefined).orderBy(asc(products.name), asc(variants.sku));

export async function eligiblePromos(q: Q, coupon: string | null) {
  const now = new Date();
  return q.select().from(promotions).where(and(
    eq(promotions.active, true), lte(promotions.startsAt, now), or(isNull(promotions.endsAt), gt(promotions.endsAt, now)),
    or(isNull(promotions.usageLimit), gt(promotions.usageLimit, promotions.usedCount)),
    coupon ? or(isNull(promotions.code), eq(promotions.code, coupon)) : isNull(promotions.code),
  ));
}
export async function setPrice(tx: Tx, actor: Actor, variantId: string, amount: number, effectiveFrom?: Date) {
  if (amount < 0) fail("Price cannot be negative");
  await tx.insert(prices).values({ variantId, amount, ...(effectiveFrom && { effectiveFrom }) });
  await audit(tx, actor, "price.set", "variant", variantId, { amount, effectiveFrom });
}
export async function setStatus(tx: Tx, actor: Actor, productId: string, status: "draft" | "published" | "archived") {
  if (status === "published" && !(await variantRows(tx, productId)).some((v) => v.active && v.price !== null)) fail("Add an active variant with a price before publishing");
  await tx.update(products).set({ status }).where(eq(products.id, productId));
  await audit(tx, actor, `product.${status}`, "product", productId);
}

// ---------- CSV import ----------
export const IMPORT_COLUMNS = ["sku", "product", "variant", "category", "brand", "description", "price", "weight_grams", "opening_stock", "unit_cost"];
export type ImportRow = { line: number; sku: string; product: string; variant: string; category: string; brand: string; description: string; price: number; weight: number; opening: number; cost: number; action: "create" | "update" };
export async function previewImport(q: Q, raw: Record<string, string>[]) {
  const ok: ImportRow[] = [], errors: { line: number; message: string }[] = [], seen = new Set<string>();
  if (!raw.length) errors.push({ line: 1, message: "The file has no rows" });
  const existing = new Map((await q.select({ sku: variants.sku, product: products.name }).from(variants).innerJoin(products, eq(products.id, variants.productId))).map((v) => [v.sku, v.product]));
  for (const [i, r] of raw.entries()) {
    const line = i + 2;
    try {
      if (!r.sku || !/^[A-Za-z0-9._-]{2,40}$/.test(r.sku)) fail("SKU is missing or has unusual characters");
      if (seen.has(r.sku)) fail(`SKU ${r.sku} appears more than once`);
      seen.add(r.sku);
      if (!r.product) fail("Product name is missing");
      const current = existing.get(r.sku);
      if (current && slugify(current) !== slugify(r.product)) fail(`SKU ${r.sku} already belongs to “${current}”`);
      const int = (v: string | undefined, n: string) => { const x = v || "0"; return /^\d{1,7}$/.test(x) ? Number(x) : fail(`${n} must be a whole number`); };
      ok.push({ line, sku: r.sku, product: r.product, variant: r.variant || "Standard", category: r.category ?? "", brand: r.brand ?? "", description: r.description ?? "", price: parseMoney(r.price ?? ""), weight: int(r.weight_grams, "weight_grams"), opening: int(r.opening_stock, "opening_stock"), cost: r.unit_cost ? parseMoney(r.unit_cost) : 0, action: current ? "update" : "create" });
    } catch (e) { if (!(e instanceof DomainError)) throw e; errors.push({ line, message: e.message }); }
  }
  return { ok, errors };
}
/** Safe to run again: matches on SKU, only adds a price when it changed, and loads opening stock once. */
export async function applyImport(tx: Tx, actor: Actor, rows: ImportRow[]) {
  const [tax] = await tx.select().from(taxCategories).orderBy(asc(taxCategories.name)).limit(1);
  for (const r of rows) {
    let categoryId: string | undefined;
    if (r.category) {
      await tx.insert(categories).values({ slug: slugify(r.category), name: r.category }).onConflictDoNothing();
      categoryId = (await tx.select().from(categories).where(eq(categories.slug, slugify(r.category))))[0].id;
    }
    const slug = slugify(r.product);
    await tx.insert(products).values({ slug, name: r.product, brand: r.brand, description: r.description, categoryId, taxCategoryId: tax.id }).onConflictDoUpdate({ target: products.slug, set: { name: r.product, brand: r.brand, description: r.description, ...(categoryId && { categoryId }) } });
    const [p] = await tx.select().from(products).where(eq(products.slug, slug));
    await tx.insert(variants).values({ productId: p.id, sku: r.sku, name: r.variant, weightGrams: r.weight }).onConflictDoUpdate({ target: variants.sku, set: { name: r.variant, weightGrams: r.weight } });
    const v = (await variantRows(tx, p.id)).find((x) => x.sku === r.sku)!;
    if (v.price !== r.price) await setPrice(tx, actor, v.id, r.price);
    if (r.opening > 0) {
      const [done] = await tx.select().from(stockMovements).where(and(eq(stockMovements.variantId, v.id), eq(stockMovements.reason, "opening_balance")));
      if (!done) await receiveStock(tx, actor, { variantId: v.id, qty: r.opening, unitCost: r.cost, reason: "opening_balance", sourceType: "import", sourceId: r.sku });
    }
  }
  await audit(tx, actor, "catalogue.import", "product", "bulk", { rows: rows.length });
}
