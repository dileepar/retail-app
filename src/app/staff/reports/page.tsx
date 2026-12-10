import { Field, Money, Section, Table } from "@/components/ui";
import { requireStaff } from "@/lib/session";
import { salesReport, stockReport } from "@/modules/finance";
export const metadata = { title: "Reports" };
const iso = (d: Date) => d.toISOString().slice(0, 10), valid = (s?: string) => !!s && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(+new Date(s));
export default async function Reports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireStaff("reports.view");
  const q = await searchParams, from = valid(q.from) ? q.from! : iso(new Date(Date.now() - 29 * 864e5)), to = valid(q.to) ? q.to! : iso(new Date());
  const [s, stock] = await Promise.all([salesReport(new Date(from), new Date(+new Date(to) + 864e5)), stockReport()]);
  const value = stock.reduce((a, r) => a + r.onHand * r.avgCost, 0);
  return <><h1 className="mb-4">Reports</h1><form className="flex flex-wrap items-end gap-4"><Field label="From" name="from" type="date" defaultValue={from} /><Field label="To" name="to" type="date" defaultValue={to} /><button className="btn-2">Update report</button></form>
    <Section title="Sales"><p className="mb-3">Paid orders, dated by when payment arrived in UTC. Refunds are dated by when they were confirmed, so they may belong to earlier orders. This is not recognized revenue.</p>
      <Table head={["Measure", "Amount"]} rows={[["Paid orders", s.orders], ["Gross sales, before discounts and tax", <Money key="1" v={s.gross} />], ["Discounts", <Money key="2" v={s.discount} />], ["Delivery charges", <Money key="3" v={s.shipping} />], ["Tax collected", <Money key="4" v={s.tax} />], ["Total charged", <Money key="5" v={s.total} />], [`Refunds (${s.refundCount})`, <Money key="6" v={s.refunds} />], [<strong key="n">Net received, with tax and delivery</strong>, <strong key="7"><Money v={s.total - s.refunds} /></strong>]]} /></Section>
    <Section title="Best sellers"><p className="mb-3">Estimated margin covers shipped units only: price after discount, before tax, minus average cost. Returns are not deducted.</p><Table empty="No sales in this period" head={["SKU", "Item", "Units", "Sales before tax", "Estimated margin"]} rows={s.top.map((t) => [t.sku, t.description, t.units, <Money key="n" v={Math.round(t.net)} />, t.shippedNet ? <span key="m"><Money v={Math.round(t.margin)} /> ({Math.round((t.margin / t.shippedNet) * 100)}%)</span> : "Not shipped yet"])} /></Section>
    <Section title="Stock value"><p>On-hand stock is worth <strong><Money v={value} /></strong> at moving average cost, right now. Quarantined units are excluded.</p></Section></>;
}
