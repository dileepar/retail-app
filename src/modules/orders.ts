import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { cartItems, carts, orderLines, orders, payments, promotions, refunds, reservations, shipmentLines, shipments, type Address } from "@/db/schema";
import { config } from "@/lib/config";
import { fail, formatMoney } from "@/lib/core";
import { sha256 } from "@/lib/crypto";
import { audit, orderEvent, queueEmail, SYSTEM, type Actor } from "./audit";
import { cartView } from "./cart";
import { moveStock } from "./inventory";
import { provider } from "./provider";
import { reconcilePayment } from "./payments";
import { openRefund } from "./refunds";

export type Order = typeof orders.$inferSelect;
export const orderLink = (o: { number: string }, t: string) => `${config.appUrl}/order/${o.number}?t=${t}`;
/** Guest links are derived, not stored, so emails can be re-sent. Only the hash is kept on the order. */
export const accessToken = (orderId: string) => sha256(`${config.webhookSecret}:order:${orderId}`).slice(0, 43);

/** Every order-changing operation starts here, so concurrent staff, customer and callback actions queue up. */
export async function lockOrder(tx: Tx, id: string): Promise<Order> {
  const [o] = await tx.select().from(orders).where(eq(orders.id, id)).for("update");
  return o ?? fail("Order not found");
}

/** Reserves stock for every line. Sorted by variant so two checkouts can never deadlock. */
export async function reserveLines(tx: Tx, orderId: string) {
  const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
  for (const l of lines.sort((a, b) => a.variantId.localeCompare(b.variantId))) {
    const qty = l.qty - l.qtyCancelled - l.qtyShipped;
    if (qty <= 0) continue;
    await moveStock(tx, SYSTEM, { variantId: l.variantId, reserved: qty, reason: "reserve", sourceType: "order", sourceId: orderId });
    await tx.insert(reservations).values({ orderLineId: l.id, variantId: l.variantId, qty }).onConflictDoUpdate({ target: reservations.orderLineId, set: { qty } });
  }
}
export async function releaseLine(tx: Tx, actor: Actor, orderId: string, lineId: string, upTo?: number) {
  const [r] = await tx.select().from(reservations).where(eq(reservations.orderLineId, lineId)).for("update");
  const qty = Math.min(r?.qty ?? 0, upTo ?? Infinity);
  if (qty <= 0) return;
  await moveStock(tx, actor, { variantId: r.variantId, reserved: -qty, reason: "release", sourceType: "order", sourceId: orderId });
  await tx.update(reservations).set({ qty: r.qty - qty }).where(eq(reservations.id, r.id));
}

export async function placeOrder(i: { cartId: string; userId: string | null; email: string; address: Address; deliveryId: string; idempotencyKey: string; expectedTotal: number }) {
  return db.transaction(async (tx) => {
    const [cart] = await tx.select().from(carts).where(eq(carts.id, i.cartId)).for("update");
    if (!cart) fail("Your cart has expired");
    const [existing] = await tx.select().from(orders).where(eq(orders.idempotencyKey, i.idempotencyKey));
    if (existing) return existing.cartId === i.cartId ? existing : fail("This checkout has already been used. Start again from your cart");

    const { items, totals, delivery } = await cartView(tx, i.cartId, i.deliveryId);
    if (!items.length) fail("Your cart is empty");
    if (!delivery) fail("Choose a delivery option");
    const bad = items.find((x) => x.problem);
    if (bad) fail(`${bad.product}: ${bad.problem}`);
    if (totals.total !== i.expectedTotal) fail(`The total has changed to ${formatMoney(totals.total)}. Check the updated summary, then place your order again`);

    if (totals.promo) {
      const [p] = await tx.update(promotions).set({ usedCount: sql`${promotions.usedCount} + 1` }).where(and(eq(promotions.id, totals.promo.id), eq(promotions.active, true), or(isNull(promotions.usageLimit), lt(promotions.usedCount, promotions.usageLimit)))).returning();
      if (!p) fail("The promotion has just ended. Check the updated total");
    }
    const [{ n }] = await tx.execute<{ n: string }>(sql`select nextval('order_seq') n`);
    const id = crypto.randomUUID();
    const [order] = await tx.insert(orders).values({
      id, number: `R${n}`, userId: i.userId, email: i.email, accessHash: sha256(accessToken(id)), currency: config.currency,
      subtotal: totals.subtotal, discount: totals.discount, shipping: totals.shipping, tax: totals.tax, total: totals.total,
      address: i.address, deliveryName: delivery!.name, promotionId: totals.promo?.id, promotionLabel: totals.promo?.name,
      policy: { returnDays: config.returnWindowDays }, cartId: i.cartId, idempotencyKey: i.idempotencyKey,
      reservedUntil: new Date(Date.now() + config.reservationMinutes * 60000),
    }).returning();
    await tx.insert(orderLines).values(totals.lines.map((l, k) => ({
      orderId: id, variantId: l.variantId, sku: items[k].sku, description: `${items[k].product} – ${items[k].variant}`, qty: l.qty,
      unitPrice: l.unitPrice, discount: l.discount, taxRateBps: l.taxRateBps, tax: l.tax, total: l.total,
    })));
    await reserveLines(tx, id);
    if (totals.total === 0) {
      await tx.update(orders).set({ status: "confirmed", paymentStatus: "not_required", reservedUntil: null }).where(eq(orders.id, id));
      await queueEmail(tx, i.email, `Order ${order.number} confirmed`, `Thanks for your order.\n\n${orderLink(order, accessToken(id))}`, id);
    } else await tx.insert(payments).values({ orderId: id, provider: provider().name, amount: totals.total, currency: config.currency });
    await orderEvent(tx, id, "order", "Order placed");
    await tx.delete(cartItems).where(eq(cartItems.cartId, i.cartId));
    await tx.update(carts).set({ coupon: null }).where(eq(carts.id, i.cartId));
    return order;
  });
}

/** Opens (or reopens) the provider payment page. The provider call happens outside any database transaction. */
export async function startPayment(orderId: string): Promise<string> {
  const pay = await db.transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (o.status !== "pending_payment") return fail("This order no longer needs a payment");
    if (o.reservedUntil && o.reservedUntil < new Date()) return fail("The time to pay for this order has run out. Please place a new order");
    const rows = await tx.select().from(payments).where(eq(payments.orderId, orderId)).orderBy(asc(payments.createdAt));
    const open = rows.find((p) => p.status !== "failed");
    const row = open ?? (await tx.insert(payments).values({ orderId, provider: provider().name, amount: o.total, currency: o.currency }).returning())[0];
    return { ...row, number: o.number };
  });
  if (pay.providerRef) return provider().sessionUrl(pay.providerRef);
  const s = await provider().createSession({ key: pay.id, amount: pay.amount, currency: pay.currency, returnUrl: `/order/${pay.number}?t=${accessToken(orderId)}` });
  await db.update(payments).set({ providerRef: s.ref }).where(eq(payments.id, pay.id));
  return s.url;
}

async function releasePromo(tx: Tx, o: Order) {
  if (o.promotionId) await tx.update(promotions).set({ usedCount: sql`greatest(0, ${promotions.usedCount} - 1)` }).where(eq(promotions.id, o.promotionId));
}
/** Unpaid orders past their reservation time are closed and their stock goes back on sale. */
export async function expireOrders() {
  const due = await db.select({ id: orders.id }).from(orders).where(and(eq(orders.status, "pending_payment"), lt(orders.reservedUntil, new Date()))).limit(50);
  for (const { id } of due) {
    for (const p of await db.select().from(payments).where(eq(payments.orderId, id))) await reconcilePayment(p.id);
    await db.transaction(async (tx) => {
      const o = await lockOrder(tx, id);
      if (o.status !== "pending_payment") return;
      for (const l of await tx.select().from(orderLines).where(eq(orderLines.orderId, id)).orderBy(asc(orderLines.variantId))) {
        await releaseLine(tx, SYSTEM, id, l.id);
        await tx.update(orderLines).set({ qtyCancelled: l.qty }).where(eq(orderLines.id, l.id));
      }
      await releasePromo(tx, o);
      await tx.update(orders).set({ status: "cancelled", reservedUntil: null }).where(eq(orders.id, id));
      await orderEvent(tx, id, "order", "Cancelled because payment was not received in time");
    });
  }
  return due.length;
}

export async function packedQty(tx: Tx, orderId: string) {
  const rows = await tx.select({ id: shipmentLines.orderLineId, qty: shipmentLines.qty }).from(shipmentLines).innerJoin(shipments, eq(shipments.id, shipmentLines.shipmentId)).where(and(eq(shipments.orderId, orderId), eq(shipments.status, "packed")));
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.id, (m.get(r.id) ?? 0) + r.qty);
  return m;
}
/** Cancels units that are not yet packed or shipped. Opens a refund when the order was paid. */
export async function cancelLines(actor: Actor, orderId: string, want: { lineId: string; qty: number }[] | "all", reason: string) {
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (o.status === "cancelled" || o.status === "completed") fail("This order can no longer be cancelled");
    const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId)).orderBy(asc(orderLines.variantId)), packed = await packedQty(tx, orderId);
    const free = (l: (typeof lines)[number]) => l.qty - l.qtyCancelled - l.qtyShipped - (packed.get(l.id) ?? 0);
    const list = want === "all" ? lines.map((l) => ({ lineId: l.id, qty: free(l) })).filter((x) => x.qty > 0) : want.filter((x) => x.qty > 0);
    if (!list.length) fail("Nothing left to cancel. Items that are packed or shipped cannot be cancelled");
    for (const w of list) {
      const l = lines.find((x) => x.id === w.lineId) ?? fail("Item not found on this order");
      if (!Number.isInteger(w.qty) || w.qty > free(l)) fail(`Only ${free(l)} of ${l.sku} can still be cancelled`);
      await releaseLine(tx, actor, orderId, l.id, w.qty);
      await tx.update(orderLines).set({ qtyCancelled: l.qtyCancelled + w.qty }).where(eq(orderLines.id, l.id));
      l.qtyCancelled += w.qty;
    }
    const all = lines.every((l) => l.qtyCancelled === l.qty);
    if (o.status === "pending_payment" && !all) fail("This order is not paid yet. Cancel the whole order instead");
    await orderEvent(tx, orderId, "order", all ? "Order cancelled" : "Part of the order was cancelled", actor);
    await audit(tx, actor, "order.cancel", "order", orderId, { list, reason });
    if (all) {
      await tx.update(orders).set({ status: "cancelled", reservedUntil: null, holdReason: null }).where(eq(orders.id, orderId));
      if (o.status === "pending_payment") await releasePromo(tx, o);
    } else await refreshFulfilment(tx, orderId);
    if (o.paymentStatus !== "unpaid" && o.paymentStatus !== "not_required") {
      // Skip units already refunded by hand (for example on a held order).
      const toRefund = list.map((w) => { const l = lines.find((x) => x.id === w.lineId)!; return { lineId: w.lineId, qty: Math.min(w.qty, l.qty - l.qtyRefunded) }; }).filter((x) => x.qty > 0);
      if (toRefund.length || all) await openRefund(tx, actor, { orderId, lines: toRefund, includeShipping: all, reason: `Cancelled: ${reason}`, key: `cancel:${orderId}:${crypto.randomUUID()}`, allowZero: true });
    }
    await queueEmail(tx, o.email, `Order ${o.number}: ${all ? "cancelled" : "part cancelled"}`, `${all ? "Your order was cancelled." : "Some items on your order were cancelled."} Any refund due will follow.\n\n${orderLink(o, accessToken(o.id))}`, orderId);
  });
}
/** Keeps fulfilment and completion status in step with line quantities. */
export async function refreshFulfilment(tx: Tx, orderId: string) {
  const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId));
  const shipped = lines.reduce((a, l) => a + l.qtyShipped, 0), left = lines.reduce((a, l) => a + l.qty - l.qtyCancelled - l.qtyShipped, 0);
  const open = await tx.select({ id: shipments.id }).from(shipments).where(and(eq(shipments.orderId, orderId), inArray(shipments.status, ["packed", "shipped", "exception", "lost"])));
  await tx.update(orders).set({ fulfilmentStatus: left === 0 && shipped > 0 ? "fulfilled" : shipped > 0 ? "partial" : "unfulfilled" }).where(eq(orders.id, orderId));
  if (left === 0 && shipped > 0 && !open.length) await tx.update(orders).set({ status: "completed" }).where(and(eq(orders.id, orderId), eq(orders.status, "confirmed")));
}
export async function setHold(actor: Actor, orderId: string, hold: boolean, reason: string) {
  if (!reason.trim()) fail("Give a reason");
  await db.transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (hold) { if (o.status !== "confirmed") fail("Only confirmed orders can be put on hold"); }
    else {
      if (o.status !== "on_hold") fail("This order is not on hold");
      const lines = await tx.select({ id: orderLines.id, need: sql<number>`${orderLines.qty} - ${orderLines.qtyCancelled} - ${orderLines.qtyShipped}`, held: reservations.qty }).from(orderLines).leftJoin(reservations, eq(reservations.orderLineId, orderLines.id)).where(eq(orderLines.orderId, orderId));
      if (lines.every((l) => l.need === 0)) fail("There is nothing left to send. Refund this order instead");
      if (lines.some((l) => (l.held ?? 0) < l.need)) fail("This order has no stock set aside. Cancel and refund it instead");
      const [open] = await tx.select().from(refunds).where(and(eq(refunds.orderId, orderId), inArray(refunds.status, ["requested", "approved", "submitted", "pending_confirmation"])));
      if (open) fail("A refund is in progress. Resolve it before releasing the hold");
    }
    await tx.update(orders).set({ status: hold ? "on_hold" : "confirmed", holdReason: hold ? reason : null }).where(eq(orders.id, orderId));
    await orderEvent(tx, orderId, "order", hold ? `Put on hold: ${reason}` : `Hold released: ${reason}`, actor, false);
    await audit(tx, actor, hold ? "order.hold" : "order.release", "order", orderId, { reason });
  });
}
