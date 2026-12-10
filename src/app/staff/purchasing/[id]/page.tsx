import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Back, Badge, Field, Hidden, Money, Section, Select, Table } from "@/components/ui";
import { db } from "@/db";
import { poLines, products, purchaseOrders, supplierInvoices, suppliers, variants } from "@/db/schema";
import { formatMoney } from "@/lib/core";
import { requireStaff } from "@/lib/session";
import { variantRows } from "@/modules/catalog";
import { can } from "@/modules/permissions";
import { poAdvance, poApprove, poInvoice, poLine, poReceive } from "../../actions";
export const metadata = { title: "Purchase order" };
export default async function Po({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireStaff(), { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [r] = await db.select().from(purchaseOrders).innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).where(eq(purchaseOrders.id, id)); if (!r) notFound();
  const po = r.purchase_orders, [lines, invs] = await Promise.all([db.select({ l: poLines, sku: variants.sku, name: variants.name, product: products.name }).from(poLines).innerJoin(variants, eq(variants.id, poLines.variantId)).innerJoin(products, eq(products.id, variants.productId)).where(eq(poLines.poId, id)).orderBy(variants.sku), db.select().from(supplierInvoices).where(eq(supplierInvoices.poId, id))]);
  const received = lines.reduce((a, { l }) => a + l.received * l.unitCost, 0), invoiced = invs.reduce((a, i) => a + i.amount, 0), edit = can(u.role, "purchasing.edit"), open = lines.filter(({ l }) => l.qty - l.received - l.cancelled > 0);
  const step = (to: string, label: string, v: "btn" | "btn-2" | "btn-3" = "btn", confirm?: string) => <ActionForm key={to} action={poAdvance} submit={label} variant={v} confirm={confirm}><Hidden id={id} to={to} /></ActionForm>;
  return <><Back href="/staff/purchasing">Purchasing</Back><h1 className="my-3">{po.number} <Badge s={po.status} /></h1><p>{r.suppliers.name}. {r.suppliers.terms}</p>
    <Section title="Items"><Table head={["SKU", "Item", "Ordered", "Received", "Rejected", "Cancelled", "Unit cost", "Value"]} rows={lines.map(({ l, ...v }) => [v.sku, `${v.product} – ${v.name}`, l.qty, l.received, l.rejected, l.cancelled, <Money key="c" v={l.unitCost} />, <Money key="t" v={l.unitCost * l.qty} />])} />
      {edit && po.status === "draft" && <div className="card mt-4"><h3 className="mb-3">Add or change an item</h3><ActionForm action={poLine} submit="Save item" variant="btn-2"><Hidden id={id} /><Select label="Item" name="variantId" options={(await variantRows(db)).map((v) => [v.id, `${v.sku}: ${v.product} – ${v.name}`])} /><Field label="Quantity" name="qty" type="number" min={0} hint="0 removes the item" className="w-32" /><Field label="Unit cost" name="cost" inputMode="decimal" className="w-32" /></ActionForm></div>}</Section>
    <div className="mt-6 flex flex-wrap gap-4">{edit && po.status === "draft" && step("submitted", "Submit for approval")}{edit && po.status === "submitted" && step("draft", "Move back to draft", "btn-2")}{can(u.role, "purchasing.approve") && po.status === "submitted" && <ActionForm action={poApprove} submit="Approve purchase order"><Hidden id={id} /></ActionForm>}{edit && ["draft", "submitted", "approved", "partially_received"].includes(po.status) && step("cancelled", po.status === "partially_received" ? "Cancel what hasn’t arrived" : "Cancel purchase order", "btn-3", "Cancel this? It can’t be undone.")}</div>
    {can(u.role, "stock.receive") && ["approved", "partially_received"].includes(po.status) && <Section title="Receive a delivery"><ActionForm action={poReceive} submit="Record delivery" key={received}><Hidden id={id} /><input type="hidden" name="key" value={crypto.randomUUID()} readOnly />{open.map(({ l, ...v }) => <fieldset key={l.id} className="flex flex-wrap gap-4"><legend className="font-bold">{v.product} – {v.name}, {l.qty - l.received - l.cancelled} expected</legend><Field label="Good" name={`good:${l.id}`} type="number" min={0} defaultValue={0} className="w-28" /><Field label="Damaged" name={`bad:${l.id}`} type="number" min={0} defaultValue={0} className="w-28" /></fieldset>)}</ActionForm></Section>}
    <Section title="Supplier invoices"><p className="mb-3">Received <Money v={received} />, invoiced <Money v={invoiced} />. {invs.length === 0 ? "" : received === invoiced ? <strong className="text-success">✓ Matches</strong> : <strong className="text-error">! Differs by {formatMoney(Math.abs(received - invoiced))}</strong>}</p>
      {invs.length > 0 && <Table head={["Reference", "Amount"]} rows={invs.map((i) => [i.reference, <Money key="m" v={i.amount} />])} />}{can(u.role, "purchasing.approve") && <ActionForm action={poInvoice} submit="Record invoice" variant="btn-2" inline className="mt-4"><Hidden id={id} /><Field label="Reference" name="reference" /><Field label="Amount" name="amount" inputMode="decimal" className="w-32" /></ActionForm>}</Section></>;
}
