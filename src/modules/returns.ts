import { and, eq, isNotNull, min } from "drizzle-orm";
import { db } from "@/db";
import { attachments, orderLines, orders, returnLines, returns, shipments } from "@/db/schema";
import { fail } from "@/lib/core";
import { sha256 } from "@/lib/crypto";
import { sql } from "drizzle-orm";
import { audit, orderEvent, queueEmail, type Actor } from "./audit";
import { moveStock } from "./inventory";
import { accessToken, lockOrder, orderLink, reserveLines } from "./orders";
import { openRefund } from "./refunds";

/** staff=true lets support accept a late return. */
export async function requestReturn(actor: Actor, i: { orderId: string; lines: { lineId: string; qty: number }[]; reason: string; note: string; key: string; staff?: boolean; file?: { path: string; mime: string } }) {
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, i.orderId);
    const [dup] = await tx.select().from(returns).where(eq(returns.operationKey, i.key));
    if (dup) return dup;
    const list = i.lines.filter((l) => l.qty > 0);
    if (!list.length) fail("Choose at least one item to return");
    if (!i.reason.trim()) fail("Choose a reason");
    const [{ first }] = await tx.select({ first: min(shipments.shippedAt) }).from(shipments).where(and(eq(shipments.orderId, o.id), isNotNull(shipments.shippedAt)));
    if (!first) fail("Nothing on this order has been sent yet");
    if (!i.staff) {
      const [{ last }] = await tx.select({ last: sql<string>`max(coalesce(${shipments.deliveredAt}, ${shipments.shippedAt}))` }).from(shipments).where(eq(shipments.orderId, o.id));
      if (Date.now() > new Date(last).getTime() + o.policy.returnDays * 864e5) fail(`The ${o.policy.returnDays}-day return period has ended`);
    }
    const [r] = await tx.insert(returns).values({ orderId: o.id, reason: i.reason, note: i.note, operationKey: i.key }).returning();
    for (const w of list) {
      const [l] = await tx.select().from(orderLines).where(and(eq(orderLines.id, w.lineId), eq(orderLines.orderId, o.id))).for("update");
      if (!l) return fail("Item not found on this order");
      const left = l.qtyShipped - l.qtyReturned;
      if (!Number.isInteger(w.qty) || w.qty > left) fail(`Only ${left} of ${l.description} can be returned`);
      await tx.update(orderLines).set({ qtyReturned: l.qtyReturned + w.qty }).where(eq(orderLines.id, l.id));
      await tx.insert(returnLines).values({ returnId: r.id, orderLineId: l.id, qty: w.qty });
    }
    if (i.file) await tx.insert(attachments).values({ returnId: r.id, file: i.file.path, mime: i.file.mime });
    await orderEvent(tx, o.id, "return", "Return requested", actor);
    await audit(tx, actor, "return.request", "return", r.id, { list });
    return r;
  });
}
async function lockReturn(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], id: string) {
  const [peek] = await tx.select().from(returns).where(eq(returns.id, id));
  if (!peek) return fail("Return not found");
  const order = await lockOrder(tx, peek.orderId);
  const [r] = await tx.select().from(returns).where(eq(returns.id, id)).for("update");
  return { r, order };
}
export async function decideReturn(actor: Actor, id: string, step: "authorized" | "rejected" | "received") {
  await db.transaction(async (tx) => {
    const { r, order } = await lockReturn(tx, id);
    const ok = step === "received" ? r.status === "authorized" : step === "rejected" ? ["requested", "authorized"].includes(r.status) : r.status === "requested";
    if (!ok) fail(`This return is already ${r.status}`);
    if (step === "rejected") for (const l of await tx.select().from(returnLines).where(eq(returnLines.returnId, id)))
      await tx.update(orderLines).set({ qtyReturned: sql`${orderLines.qtyReturned} - ${l.qty}` }).where(eq(orderLines.id, l.orderLineId));
    await tx.update(returns).set({ status: step }).where(eq(returns.id, id));
    const msg = { authorized: "Return approved. Please send the items back", rejected: "Return declined", received: "Returned items received" }[step];
    await orderEvent(tx, r.orderId, "return", msg, actor);
    await audit(tx, actor, `return.${step}`, "return", id);
    await queueEmail(tx, order.email, `Return for order ${order.number}`, `${msg}.\n\n${orderLink(order, accessToken(order.id))}`, order.id);
  });
}
/** Inspection is the only way a returned unit reaches stock, and it can only run once. */
export async function inspectReturn(actor: Actor, id: string, decisions: Record<string, "restock" | "quarantine" | "write_off">) {
  await db.transaction(async (tx) => {
    const { r } = await lockReturn(tx, id);
    if (r.status !== "received") fail(`This return is ${r.status}, so it cannot be inspected`);
    for (const l of await tx.select().from(returnLines).innerJoin(orderLines, eq(orderLines.id, returnLines.orderLineId)).where(eq(returnLines.returnId, id))) {
      const d = decisions[l.return_lines.id] ?? fail("Choose what happens to every item");
      await tx.update(returnLines).set({ disposition: d }).where(eq(returnLines.id, l.return_lines.id));
      const unitCost = l.order_lines.qtyShipped ? Math.round(l.order_lines.costTotal / l.order_lines.qtyShipped) : 0;
      if (d !== "write_off") await moveStock(tx, actor, { variantId: l.order_lines.variantId, onHand: d === "restock" ? l.return_lines.qty : 0, quarantined: d === "quarantine" ? l.return_lines.qty : 0, reason: `return_${d}`, sourceType: "return", sourceId: id, unitCost });
    }
    await tx.update(returns).set({ status: "inspected" }).where(eq(returns.id, id));
    await orderEvent(tx, r.orderId, "return", "Returned items inspected", actor);
    await audit(tx, actor, "return.inspect", "return", id, decisions);
  });
}
export async function refundReturn(actor: Actor, id: string, includeShipping: boolean) {
  await db.transaction(async (tx) => {
    const { r } = await lockReturn(tx, id);
    if (r.status !== "inspected") fail(r.status === "closed" ? "This return is already closed" : "Inspect the items first");
    const lines = await tx.select().from(returnLines).where(eq(returnLines.returnId, id));
    await openRefund(tx, actor, { orderId: r.orderId, lines: lines.map((l) => ({ lineId: l.orderLineId, qty: l.qty })), includeShipping, reason: `Return: ${r.reason}`, key: `return:${id}`, returnId: id });
    await tx.update(returns).set({ status: "closed" }).where(eq(returns.id, id));
  });
}
/** A replacement is its own linked order at no charge, with its own stock reservation. */
export async function replaceReturn(actor: Actor, id: string) {
  return db.transaction(async (tx) => {
    const { r, order } = await lockReturn(tx, id);
    if (r.status !== "inspected") fail(r.status === "closed" ? "This return is already closed" : "Inspect the items first");
    const [{ n }] = await tx.execute<{ n: string }>(sql`select nextval('order_seq') n`);
    const newId = crypto.randomUUID();
    const [o] = await tx.insert(orders).values({
      id: newId, number: `R${n}`, userId: order.userId, email: order.email, accessHash: sha256(accessToken(newId)), status: "confirmed", paymentStatus: "not_required", currency: order.currency,
      subtotal: 0, discount: 0, shipping: 0, tax: 0, total: 0, address: order.address, deliveryName: order.deliveryName, policy: order.policy, idempotencyKey: `replace:${id}`, replacementOf: order.id,
    }).returning();
    const lines = await tx.select().from(returnLines).innerJoin(orderLines, eq(orderLines.id, returnLines.orderLineId)).where(eq(returnLines.returnId, id));
    await tx.insert(orderLines).values(lines.map(({ return_lines: rl, order_lines: l }) => ({ orderId: newId, variantId: l.variantId, sku: l.sku, description: l.description, qty: rl.qty, unitPrice: 0, discount: 0, taxRateBps: 0, tax: 0, total: 0 })));
    await reserveLines(tx, newId);
    await tx.update(returns).set({ status: "closed", replacementOrderId: newId }).where(eq(returns.id, id));
    await orderEvent(tx, order.id, "return", `Replacement order ${o.number} created`, actor);
    await orderEvent(tx, newId, "order", `Replacement for order ${order.number}`, actor);
    await audit(tx, actor, "return.replace", "return", id, { replacement: o.number });
    return o;
  });
}
