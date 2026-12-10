import { and, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { exportBatches, exportEntries, payments, payoutLines, payouts, refunds } from "@/db/schema";
import { DomainError, fail, formatMoney, minorFactor, parseMoney, toCsv } from "@/lib/core";
import { audit, type Actor } from "./audit";

/** Payout file columns: type (charge, refund, dispute, adjustment), reference, amount, fee. Amounts are positive. */
export async function importPayout(actor: Actor, reference: string, paidOn: Date, rows: Record<string, string>[]) {
  if (!reference.trim()) fail("Enter the payout reference");
  if (!rows.length) fail("The file has no rows");
  await db.transaction(async (tx) => {
    const [po] = await tx.insert(payouts).values({ reference, paidOn }).onConflictDoNothing().returning();
    if (!po) return fail("This payout has already been imported");
    for (const [i, r] of rows.entries()) {
      try {
        const type = r.type as "charge" | "refund" | "dispute" | "adjustment";
        if (!["charge", "refund", "dispute", "adjustment"].includes(type)) fail(`unknown type “${r.type}”`);
        if (!r.reference) fail("reference is missing");
        const amount = parseMoney(r.amount ?? ""), fee = parseMoney(r.fee || "0");
        let issue: string | null = null;
        if (type === "charge") {
          const [p] = await tx.select().from(payments).where(eq(payments.providerRef, r.reference));
          issue = !p || p.status !== "captured" ? "No matching payment in this system" : p.amount !== amount ? `Payment here is ${formatMoney(p.amount)}` : null;
        } else if (type === "refund") {
          const [f] = await tx.select().from(refunds).where(eq(refunds.operationKey, r.reference.replace(/^re_/, "")));
          issue = !f || f.status !== "confirmed" ? "No matching refund in this system" : f.amount !== amount ? `Refund here is ${formatMoney(f.amount)}` : null;
        } else issue = type === "dispute" ? "Customer disputed this payment. Send evidence to the provider" : "Explain this adjustment";
        const [ins] = await tx.insert(payoutLines).values({ payoutId: po.id, type, providerRef: r.reference, amount, fee, status: issue ? "exception" : "matched", issue }).onConflictDoNothing().returning();
        if (!ins) fail("this transaction was already in another payout");
      } catch (e) { if (e instanceof DomainError) throw new DomainError(`Row ${i + 2}: ${e.message}`); throw e; }
    }
    await audit(tx, actor, "payout.import", "payout", po.id, { reference, rows: rows.length });
  });
}
export async function resolveException(actor: Actor, id: string, resolution: string) {
  if (!resolution.trim()) fail("Explain how this was resolved");
  const [r] = await db.update(payoutLines).set({ status: "resolved", resolution, ownerId: actor.id }).where(and(eq(payoutLines.id, id), eq(payoutLines.status, "exception"))).returning();
  if (!r) fail("This is already resolved");
  await audit(db, actor, "payout.resolve", "payout_line", id, { resolution });
}
/** Money we recorded that the provider has not paid out yet. */
export const awaitingPayout = () => db.execute<{ kind: string; ref: string; amount: string; number: string; at: string }>(sql`
  select 'charge' kind, p.provider_ref ref, p.amount, o.number, p.captured_at at from payments p join orders o on o.id = p.order_id where p.status = 'captured' and not exists (select 1 from payout_lines l where l.type = 'charge' and l.provider_ref = p.provider_ref)
  union all
  select 'refund', 're_' || r.operation_key, r.amount, o.number, r.confirmed_at from refunds r join orders o on o.id = r.order_id where r.status = 'confirmed' and not exists (select 1 from payout_lines l where l.type = 'refund' and l.provider_ref = 're_' || r.operation_key)
  order by 5`);

/** Each payment or refund is exported exactly once, even if the button is pressed twice. */
export async function createExport(actor: Actor) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7001)`);
    const rows = await tx.execute<{ key: string; type: string; at: string; number: string; amount: string; tax: string; ref: string }>(sql`
      select * from (
        select 'payment:' || p.id key, 'payment' type, p.captured_at at, o.number, p.amount, o.tax, p.provider_ref ref from payments p join orders o on o.id = p.order_id where p.status = 'captured'
        union all select 'refund:' || r.id, 'refund', r.confirmed_at, o.number, -r.amount, null, r.operation_key from refunds r join orders o on o.id = r.order_id where r.status = 'confirmed'
        union all select 'invoice:' || i.id, 'supplier_invoice', i.created_at, po.number, -i.amount, null, i.reference from supplier_invoices i join purchase_orders po on po.id = i.po_id
      ) x where not exists (select 1 from export_entries e where e.key = x.key) order by at`);
    if (!rows.length) return fail("Everything has already been exported");
    const csv = toCsv([["entry_id", "type", "date", "document", "amount", "order_tax", "reference"], ...rows.map((r) => [r.key, r.type, new Date(r.at).toISOString().slice(0, 10), r.number, Number(r.amount) / minorFactor, r.tax === null ? "" : Number(r.tax) / minorFactor, r.ref])]);
    const [b] = await tx.insert(exportBatches).values({ csv, rows: rows.length, actorId: actor.id }).returning();
    await tx.insert(exportEntries).values(rows.map((r) => ({ key: r.key, batchId: b.id })));
    await audit(tx, actor, "accounting.export", "export", b.id, { rows: rows.length });
    return b;
  });
}
/**
 * Date basis: sales by payment date, refunds by confirmation date. Margin by order payment date, cost of shipped units at average cost.
 */
export async function salesReport(from: Date, to: Date) {
  const paid = sql`(select min(p.captured_at) from payments p where p.order_id = o.id and p.status = 'captured')`;
  const a = from.toISOString(), b = to.toISOString();
  const [s] = await db.execute<Record<string, string>>(sql`select count(*) orders, coalesce(sum(o.subtotal),0) gross, coalesce(sum(o.discount),0) discount, coalesce(sum(o.shipping),0) shipping, coalesce(sum(o.tax),0) tax, coalesce(sum(o.total),0) total from orders o where ${paid} >= ${a} and ${paid} < ${b}`);
  const [r] = await db.select({ n: sql<string>`count(*)`, sum: sql<string>`coalesce(sum(${refunds.amount}),0)` }).from(refunds).where(and(eq(refunds.status, "confirmed"), gte(refunds.confirmedAt, from), lt(refunds.confirmedAt, to)));
  const top = await db.execute<{ sku: string; description: string; units: string; net: string; shipped_net: string; cost: string }>(sql`
    select l.sku, max(l.description) description, sum(l.qty - l.qty_cancelled) units, sum((l.qty * l.unit_price - l.discount) * (l.qty - l.qty_cancelled) / l.qty) net, sum((l.qty * l.unit_price - l.discount) * l.qty_shipped / l.qty) shipped_net, sum(l.cost_total) cost
    from order_lines l join orders o on o.id = l.order_id where ${paid} >= ${a} and ${paid} < ${b} group by l.sku order by net desc limit 20`);
  return { orders: Number(s.orders), gross: Number(s.gross), discount: Number(s.discount), shipping: Number(s.shipping), tax: Number(s.tax), total: Number(s.total), refunds: Number(r.sum), refundCount: Number(r.n), top: top.map((t) => ({ ...t, units: Number(t.units), net: Number(t.net), margin: Number(t.shipped_net) - Number(t.cost), shippedNet: Number(t.shipped_net) })) };
}
export async function stockReport() {
  const rows = await db.execute<Record<string, string>>(sql`
    select v.id, v.sku, p.name product, v.name variant, v.reorder_point, v.avg_cost, coalesce(s.on_hand,0) on_hand, coalesce(s.reserved,0) reserved, coalesce(s.quarantined,0) quarantined,
      coalesce((select sum(l.qty - l.received - l.cancelled) from po_lines l join purchase_orders o on o.id = l.po_id where l.variant_id = v.id and o.status in ('approved','partially_received')),0) incoming
    from variants v join products p on p.id = v.product_id left join stock_levels s on s.variant_id = v.id where v.active order by p.name, v.sku`);
  return rows.map((r) => ({ id: r.id, sku: r.sku, name: `${r.product} – ${r.variant}`, reorder: Number(r.reorder_point), avgCost: Number(r.avg_cost), onHand: Number(r.on_hand), reserved: Number(r.reserved), quarantined: Number(r.quarantined), incoming: Number(r.incoming), available: Number(r.on_hand) - Number(r.reserved) }));
}
