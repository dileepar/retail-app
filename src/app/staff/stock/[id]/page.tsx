import { desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Back, Field, Hidden, Section, Select, Table } from "@/components/ui";
import { db } from "@/db";
import { stockMovements as m, users } from "@/db/schema";
import { formatDateTime, formatMoney } from "@/lib/core";
import { requireStaff } from "@/lib/session";
import { stockReport } from "@/modules/finance";
import { can } from "@/modules/permissions";
import { reorderPoint, stockCount, stockQuarantine } from "../../actions";
export const metadata = { title: "Stock item" };
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "");
export default async function StockItem({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireStaff(), { id } = await params, r = (await stockReport()).find((x) => x.id === id);
  if (!r) notFound();
  const moves = await db.select({ m, who: users.name }).from(m).leftJoin(users, eq(users.id, m.actorId)).where(eq(m.variantId, id)).orderBy(desc(m.createdAt)).limit(100);
  return <><Back href="/staff/stock">Stock</Back><h1 className="my-3">{r.name}</h1><p>{r.sku}. <strong>{r.available} available</strong>: {r.onHand} on hand, {r.reserved} reserved. {r.quarantined} quarantined, {r.incoming} incoming. Average cost {formatMoney(r.avgCost)}.</p>
    {can(u.role, "stock.adjust") && <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <div className="card"><h2 className="mb-3">Record a count</h2><ActionForm action={stockCount} submit="Save count" key={r.onHand}><Hidden id={id} /><Field label="Units on the shelf" name="counted" type="number" min={0} defaultValue={r.onHand} className="w-32" /><Field label="Reason" name="note" /></ActionForm></div>
      {r.quarantined > 0 && <div className="card"><h2 className="mb-3">Move quarantined units</h2><ActionForm action={stockQuarantine} submit="Move units"><Hidden id={id} /><Field label="Quantity" name="qty" type="number" min={1} max={r.quarantined} className="w-32" /><Select label="Move to" name="to" options={[["write_off", "Write off"], ["supplier_return", "Return to supplier"], ["restock", "Sellable stock"]]} /><Field label="Reason or reference" name="note" /></ActionForm></div>}
      <div className="card"><h2 className="mb-3">Reorder point</h2><ActionForm action={reorderPoint} submit="Save reorder point" variant="btn-2"><Hidden id={id} /><Field label="Warn at or below" name="point" type="number" min={0} defaultValue={r.reorder} className="w-32" /></ActionForm></div></div>}
    <Section title="Movements"><Table caption="Movements" head={["When", "Reason", "On hand", "Reserved", "Quarantined", "Source", "Who"]} rows={moves.map(({ m, who }) => [formatDateTime(m.createdAt), <>{m.reason.replaceAll("_", " ")}{m.note && <span className="block text-dark">{m.note}</span>}</>, signed(m.onHand), signed(m.reserved), signed(m.quarantined), `${m.sourceType.replace("_", " ")} ${m.sourceId.slice(0, 10)}`, who ?? "System"])} /></Section></>;
}
