import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { orderLines, orders, payments, refunds } from "@/db/schema";
import { config } from "@/lib/config";
import { fail, formatMoney } from "@/lib/core";
import { audit, enqueue, orderEvent, queueEmail, SYSTEM, type Actor } from "./audit";
import { accessToken, lockOrder, orderLink } from "./orders";
import { lineRefund } from "./pricing";
import { provider, type ProviderStatus } from "./provider";

const DEAD = ["failed", "rejected"] as const;
/** Requests a refund. Counts in-flight refunds, so overlapping requests can never exceed the payment. */
export async function openRefund(tx: Tx, actor: Actor, i: { orderId: string; lines: { lineId: string; qty: number }[]; includeShipping: boolean; reason: string; key: string; returnId?: string; allowZero?: boolean }) {
  const o = await lockOrder(tx, i.orderId);
  const [dup] = await tx.select().from(refunds).where(eq(refunds.operationKey, i.key));
  if (dup) return dup;
  if (!i.reason.trim()) fail("Give a reason for the refund");
  const pays = await tx.select().from(payments).where(and(eq(payments.orderId, o.id), eq(payments.status, "captured"))).orderBy(payments.capturedAt).for("update");
  if (!pays.length) return fail("This order has no payment to refund");
  const prior = await tx.select().from(refunds).where(and(eq(refunds.orderId, o.id), notInArray(refunds.status, [...DEAD])));
  let amount = 0;
  for (const w of i.lines) {
    const [l] = await tx.select().from(orderLines).where(and(eq(orderLines.id, w.lineId), eq(orderLines.orderId, o.id))).for("update");
    if (!l) return fail("Item not found on this order");
    amount += lineRefund(l, w.qty);
    await tx.update(orderLines).set({ qtyRefunded: l.qtyRefunded + w.qty }).where(eq(orderLines.id, l.id));
  }
  const shipping = i.includeShipping ? o.shipping - prior.reduce((a, r) => a + r.shipping, 0) : 0;
  amount += shipping;
  if (amount <= 0) return i.allowZero ? null : fail("Choose at least one item to refund");
  const pay = pays[0], used = prior.filter((r) => r.paymentId === pay.id).reduce((a, r) => a + r.amount, 0);
  if (used + amount > pay.amount) fail(`Only ${formatMoney(pay.amount - used)} can still be refunded`);
  const [r] = await tx.insert(refunds).values({ orderId: o.id, paymentId: pay.id, returnId: i.returnId, amount, shipping, lines: i.lines, reason: i.reason, operationKey: i.key, requestedBy: actor.id }).returning();
  await audit(tx, actor, "refund.request", "refund", r.id, { amount, reason: i.reason });
  await orderEvent(tx, o.id, "refund", `Refund of ${formatMoney(amount)} requested`, actor);
  return r;
}
/** Sends back a whole payment taken by mistake (for example, the customer paid twice). */
export async function refundExtraPayment(actor: Actor, orderId: string) {
  await db.transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    const pays = await tx.select().from(payments).where(and(eq(payments.orderId, o.id), eq(payments.status, "captured"))).orderBy(payments.capturedAt);
    const extra = pays[1] ?? fail("There is no extra payment on this order");
    const key = `extra:${extra.id}`;
    const [r] = await tx.insert(refunds).values({ orderId, paymentId: extra.id, amount: extra.amount, lines: [], reason: "Duplicate payment", operationKey: key, requestedBy: actor.id }).onConflictDoNothing().returning();
    if (!r) fail("This extra payment is already being refunded");
    await audit(tx, actor, "refund.request", "refund", r.id, { amount: extra.amount, reason: "Duplicate payment" });
  });
}
async function undoLines(tx: Tx, r: typeof refunds.$inferSelect) {
  for (const l of r.lines) await tx.update(orderLines).set({ qtyRefunded: sql`${orderLines.qtyRefunded} - ${l.qty}` }).where(eq(orderLines.id, l.lineId));
}
export async function decideRefund(actor: Actor, refundId: string, approve: boolean) {
  await db.transaction(async (tx) => {
    const [peek] = await tx.select().from(refunds).where(eq(refunds.id, refundId));
    if (!peek) return fail("Refund not found");
    await lockOrder(tx, peek.orderId);
    const [r] = await tx.select().from(refunds).where(eq(refunds.id, refundId)).for("update");
    if (r.status !== "requested") fail("This refund has already been decided");
    if (approve && r.amount >= config.refundDualApproval && r.requestedBy === actor.id) fail(`Refunds of ${formatMoney(config.refundDualApproval)} or more must be approved by someone else`);
    await tx.update(refunds).set({ status: approve ? "approved" : "rejected", approvedBy: actor.id }).where(eq(refunds.id, r.id));
    if (approve) await enqueue(tx, "refund.submit", { refundId: r.id }, { dedupeKey: `refund:${r.id}` });
    else { await undoLines(tx, r); await orderEvent(tx, r.orderId, "refund", "Refund request was declined", actor); }
    await audit(tx, actor, approve ? "refund.approve" : "refund.reject", "refund", r.id, { amount: r.amount });
  });
}
async function settle(refundId: string, status: ProviderStatus, error?: string) {
  await db.transaction(async (tx) => {
    const [peek] = await tx.select().from(refunds).where(eq(refunds.id, refundId));
    const o = await lockOrder(tx, peek.orderId);
    const [r] = await tx.select().from(refunds).where(eq(refunds.id, refundId)).for("update");
    if (r.status !== "submitted" && r.status !== "pending_confirmation") return;
    if (status === "pending" || status === "unknown") return void (await tx.update(refunds).set({ status: "pending_confirmation", error }).where(eq(refunds.id, r.id)));
    if (status === "failed") {
      await tx.update(refunds).set({ status: "failed", error: error ?? "The provider refused the refund" }).where(eq(refunds.id, r.id));
      await undoLines(tx, r);
      return void (await orderEvent(tx, o.id, "refund", `Refund of ${formatMoney(r.amount)} failed`, SYSTEM, false));
    }
    await tx.update(refunds).set({ status: "confirmed", confirmedAt: new Date(), error: null }).where(eq(refunds.id, r.id));
    const [{ paid, back }] = await tx.execute<{ paid: string; back: string }>(sql`select (select coalesce(sum(amount),0) from payments where order_id=${o.id} and status='captured') paid, (select coalesce(sum(amount),0) from refunds where order_id=${o.id} and status='confirmed') back`);
    await tx.update(orders).set({ paymentStatus: Number(back) >= Number(paid) ? "refunded" : Number(paid) - Number(back) >= o.total ? "paid" : "partially_refunded" }).where(eq(orders.id, o.id));
    // A held order with nothing left to send is finished once its money has gone back.
    if (o.status === "on_hold" && Number(back) >= Number(paid)) {
      const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, o.id));
      if (lines.every((l) => l.qtyCancelled === l.qty)) await tx.update(orders).set({ status: "cancelled", holdReason: null }).where(eq(orders.id, o.id));
    }
    await orderEvent(tx, o.id, "refund", `Refunded ${formatMoney(r.amount)}`);
    await queueEmail(tx, o.email, `Refund for order ${o.number}`, `We have refunded ${formatMoney(r.amount)}.\n\n${orderLink(o, accessToken(o.id))}`, o.id);
  });
}
/** Job handler. The stable operation key makes a repeat submission safe at the provider. */
export async function submitRefund(refundId: string) {
  const [r] = await db.update(refunds).set({ status: "submitted" }).where(and(eq(refunds.id, refundId), inArray(refunds.status, ["approved", "submitted"]))).returning();
  if (!r) return;
  const [p] = await db.select().from(payments).where(eq(payments.id, r.paymentId));
  let status: ProviderStatus = "unknown", err: string | undefined;
  try { status = await provider().refund({ key: r.operationKey, chargeRef: p.providerRef!, amount: r.amount, currency: p.currency }); }
  catch (e) { err = String(e); } // uncertain: never assume it failed
  await settle(refundId, status, err);
}
export async function reconcileRefunds() {
  for (const r of await db.select().from(refunds).where(inArray(refunds.status, ["pending_confirmation", "submitted"]))) {
    const status = await provider().getRefundStatus(r.operationKey);
    if (status === "succeeded" || status === "failed") await settle(r.id, status);
  }
}
