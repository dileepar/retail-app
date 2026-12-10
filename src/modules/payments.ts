import { and, eq, inArray, isNotNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { orderLines, orders, paymentEvents, payments } from "@/db/schema";
import { config } from "@/lib/config";
import { DomainError } from "@/lib/core";
import { enqueue, orderEvent, queueEmail, SYSTEM } from "./audit";
import { accessToken, lockOrder, orderLink, reserveLines } from "./orders";
import { provider, type ProviderEvent } from "./provider";

/** Step 1: record the callback durably. Duplicates are dropped by the unique event id. */
export async function recordEvent(e: ProviderEvent) {
  await db.transaction(async (tx) => {
    const [row] = await tx.insert(paymentEvents).values({ provider: provider().name, eventId: e.id, payload: { ref: e.ref, status: e.status, amount: e.amount, currency: e.currency } }).onConflictDoNothing().returning();
    if (row) await enqueue(tx, "payment.event", { eventRowId: row.id }, { dedupeKey: `pe:${row.id}` });
  });
}
/** Step 2: apply it once. Safe to call any number of times, in any order. */
export async function processEvent(eventRowId: string) {
  await db.transaction(async (tx) => {
    const [ev] = await tx.select().from(paymentEvents).where(eq(paymentEvents.id, eventRowId)).for("update");
    if (!ev || ev.processedAt) return;
    const done = (outcome: string) => tx.update(paymentEvents).set({ processedAt: new Date(), outcome }).where(eq(paymentEvents.id, ev.id));
    const [found] = await tx.select().from(payments).where(eq(payments.providerRef, ev.payload.ref));
    if (!found) throw new Error(`No payment matches ${ev.payload.ref}`); // retried, then shown as a failed job
    const o = await lockOrder(tx, found.orderId);
    const [pay] = await tx.select().from(payments).where(eq(payments.id, found.id)).for("update");

    // Captured is final: late "pending" or "failed" messages cannot undo it.
    if (pay.status === "captured") return void (await done("ignored: already captured"));
    if (ev.payload.status === "pending") { if (pay.status === "created") await tx.update(payments).set({ status: "pending" }).where(eq(payments.id, pay.id)); return void (await done("pending")); }
    if (ev.payload.status === "failed") {
      await tx.update(payments).set({ status: "failed" }).where(eq(payments.id, pay.id));
      await orderEvent(tx, o.id, "payment", "Payment was declined");
      return void (await done("failed"));
    }
    await tx.update(payments).set({ status: "captured", capturedAt: new Date(), amount: ev.payload.amount }).where(eq(payments.id, pay.id));
    const hold = async (reason: string) => {
      await tx.update(orders).set({ status: "on_hold", holdReason: reason, reservedUntil: null, ...(o.paymentStatus === "unpaid" && { paymentStatus: "paid" as const }) }).where(eq(orders.id, o.id));
      await orderEvent(tx, o.id, "payment", "Payment received. Our team is checking this order");
      await orderEvent(tx, o.id, "order", `On hold: ${reason}`, SYSTEM, false);
      await done(`hold: ${reason}`);
    };
    if (o.paymentStatus !== "unpaid") return hold("Paid twice. Refund the extra payment");
    if (ev.payload.amount !== o.total || ev.payload.currency !== o.currency) return hold("Amount paid does not match the order total");
    if (o.status === "cancelled") {
      // Paid after the reservation ran out: take stock again if we can, otherwise staff must refund.
      try {
        await tx.transaction(async (sp) => {
          await sp.update(orderLines).set({ qtyCancelled: 0 }).where(eq(orderLines.orderId, o.id));
          await reserveLines(sp, o.id);
        });
      } catch (e) { if (!(e instanceof DomainError)) throw e; return hold("Paid after the order was cancelled and stock is gone. Refund the customer"); }
      return hold("Paid after the order was cancelled. Stock is set aside. Confirm with the customer or refund");
    }
    if (o.total >= config.reviewThreshold) return hold("High value order. Review before release");
    await tx.update(orders).set({ status: "confirmed", paymentStatus: "paid", reservedUntil: null }).where(eq(orders.id, o.id));
    await orderEvent(tx, o.id, "payment", "Payment received");
    await queueEmail(tx, o.email, `Order ${o.number} confirmed`, `Thanks for your order. We will email you when it ships.\n\n${orderLink(o, accessToken(o.id))}`, o.id);
    await done("captured");
  });
}
/** Asks the provider for the truth. Used when a callback is missing or a call timed out. */
export async function reconcilePayment(paymentId: string) {
  const [p] = await db.select().from(payments).where(eq(payments.id, paymentId));
  if (!p?.providerRef || p.status === "captured") return;
  const status = await provider().getStatus(p.providerRef);
  if (status === "unknown" || status === "pending" || status === p.status) return;
  await recordEvent({ id: `recon:${p.providerRef}:${status}`, ref: p.providerRef, status, amount: p.amount, currency: p.currency });
  const [ev] = await db.select().from(paymentEvents).where(eq(paymentEvents.eventId, `recon:${p.providerRef}:${status}`));
  if (ev) await processEvent(ev.id);
}
export async function reconcileOpenPayments() {
  const rows = await db.select({ id: payments.id }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId))
    .where(and(inArray(payments.status, ["created", "pending"]), isNotNull(payments.providerRef), lt(payments.createdAt, new Date(Date.now() - 20000)))).limit(200);
  for (const r of rows) await reconcilePayment(r.id);
}
