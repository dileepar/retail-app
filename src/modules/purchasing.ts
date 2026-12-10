import { eq, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { poLines, purchaseOrders, receiptLines, receipts, supplierInvoices } from "@/db/schema";
import { fail } from "@/lib/core";
import { audit, type Actor } from "./audit";
import { moveStock, receiveStock } from "./inventory";

async function lockPo(tx: Tx, id: string) {
  const [po] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).for("update");
  return po ?? fail("Purchase order not found");
}
export async function createPo(actor: Actor, supplierId: string, expectedOn: Date | null) {
  const [{ n }] = await db.execute<{ n: string }>(sql`select nextval('po_seq') n`);
  const [po] = await db.insert(purchaseOrders).values({ number: `PO${n}`, supplierId, expectedOn, createdBy: actor.id }).returning();
  await audit(db, actor, "po.create", "purchase_order", po.id);
  return po;
}
export async function setPoLine(actor: Actor, poId: string, variantId: string, qty: number, unitCost: number) {
  await db.transaction(async (tx) => {
    const po = await lockPo(tx, poId);
    if (po.status !== "draft") fail("Only draft purchase orders can be edited");
    if (!Number.isInteger(qty) || qty < 0) fail("Quantity must be a whole number");
    if (qty === 0) await tx.delete(poLines).where(sql`${poLines.poId} = ${poId} and ${poLines.variantId} = ${variantId}`);
    else await tx.insert(poLines).values({ poId, variantId, qty, unitCost }).onConflictDoUpdate({ target: [poLines.poId, poLines.variantId], set: { qty, unitCost } });
    await audit(tx, actor, "po.line", "purchase_order", poId, { variantId, qty, unitCost });
  });
}
export async function advancePo(actor: Actor, poId: string, to: "submitted" | "approved" | "draft" | "cancelled") {
  await db.transaction(async (tx) => {
    const po = await lockPo(tx, poId);
    const from = { submitted: ["draft"], approved: ["submitted"], draft: ["submitted"], cancelled: ["draft", "submitted", "approved", "partially_received"] }[to];
    if (!from.includes(po.status)) fail(`A ${po.status.replace("_", " ")} purchase order cannot become ${to}`);
    if (to === "submitted" && !(await tx.select().from(poLines).where(eq(poLines.poId, poId))).length) fail("Add at least one item first");
    if (to === "approved" && po.createdBy === actor.id) fail("Someone other than the person who created it must approve it");
    // Cancelling after a partial delivery closes the remainder and keeps what arrived.
    if (to === "cancelled") await tx.update(poLines).set({ cancelled: sql`${poLines.qty} - ${poLines.received}` }).where(eq(poLines.poId, poId));
    await tx.update(purchaseOrders).set({ status: to === "cancelled" && po.status === "partially_received" ? "received" : to, ...(to === "approved" && { approvedBy: actor.id }) }).where(eq(purchaseOrders.id, poId));
    await audit(tx, actor, `po.${to}`, "purchase_order", poId);
  });
}
/** Accepted units become sellable. Rejected units go to quarantine and stay outstanding from the supplier. */
export async function receivePo(actor: Actor, poId: string, want: { lineId: string; accepted: number; rejected: number }[], key: string) {
  await db.transaction(async (tx) => {
    const po = await lockPo(tx, poId);
    const [dup] = await tx.select().from(receipts).where(eq(receipts.operationKey, key));
    if (dup) return;
    if (!["approved", "partially_received"].includes(po.status)) fail("Approve this purchase order before receiving it");
    const list = want.filter((w) => w.accepted > 0 || w.rejected > 0);
    if (!list.length) fail("Enter at least one quantity");
    const [rec] = await tx.insert(receipts).values({ poId, operationKey: key, actorId: actor.id }).returning();
    const lines = await tx.select().from(poLines).where(eq(poLines.poId, poId));
    for (const w of list) {
      const l = lines.find((x) => x.id === w.lineId) ?? fail("Item not found on this purchase order");
      const left = l.qty - l.received - l.cancelled;
      if (![w.accepted, w.rejected].every((n) => Number.isInteger(n) && n >= 0)) fail("Quantities must be whole numbers");
      if (w.accepted > left) fail(`Only ${left} of this item are still expected. Send any extra back to the supplier`);
      await tx.insert(receiptLines).values({ receiptId: rec.id, poLineId: l.id, accepted: w.accepted, rejected: w.rejected, unitCost: l.unitCost });
      await receiveStock(tx, actor, { variantId: l.variantId, qty: w.accepted, unitCost: l.unitCost, reason: "receipt", sourceType: "purchase_order", sourceId: po.number });
      if (w.rejected) await moveStock(tx, actor, { variantId: l.variantId, quarantined: w.rejected, reason: "receipt_rejected", sourceType: "purchase_order", sourceId: po.number, unitCost: l.unitCost });
      l.received += w.accepted;
      await tx.update(poLines).set({ received: l.received, rejected: l.rejected + w.rejected }).where(eq(poLines.id, l.id));
    }
    await tx.update(purchaseOrders).set({ status: lines.every((l) => l.received + l.cancelled >= l.qty) ? "received" : "partially_received" }).where(eq(purchaseOrders.id, poId));
    await audit(tx, actor, "po.receive", "purchase_order", poId, list);
  });
}
export async function addInvoice(actor: Actor, poId: string, reference: string, amount: number) {
  if (!reference.trim()) fail("Enter the invoice reference");
  const [row] = await db.insert(supplierInvoices).values({ poId, reference, amount }).onConflictDoNothing().returning();
  if (!row) fail("That invoice reference is already recorded");
  await audit(db, actor, "po.invoice", "purchase_order", poId, { reference, amount });
}
