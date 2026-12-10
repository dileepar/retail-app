import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireStaff } from "@/lib/session";
import { can, type Permission } from "@/modules/permissions";
export default async function Today() {
  const u = await requireStaff();
  const [n] = await db.execute<Record<string, string>>(sql`select
    (select count(*) from orders where status='confirmed' and fulfilment_status <> 'fulfilled') pick,
    (select count(*) from orders where status='confirmed' and fulfilment_status <> 'fulfilled' and created_at < now() - interval '2 days') overdue,
    (select count(*) from shipments where status='packed') packed, (select count(*) from orders where status='on_hold') held,
    (select count(*) from shipments where status in ('exception','lost')) trouble, (select count(*) from returns where status not in ('closed','rejected')) returns,
    (select count(*) from refunds where status='requested') refunds, (select count(*) from refunds where status in ('failed','pending_confirmation')) stuck,
    (select count(*) from support_cases where status='open') cases, (select count(*) from payout_lines where status='exception') payouts,
    (select count(*) from jobs where status='failed' or (status='queued' and run_at < now() - interval '2 minutes')) jobs, (select count(*) from purchase_orders where status='submitted') pos,
    (select count(*) from variants v left join stock_levels s on s.variant_id=v.id where v.active and coalesce(s.on_hand-s.reserved,0) <= v.reorder_point) low`);
  const q: [string, string, string, Permission | null][] = [
    ["pick", "Orders to pick and pack", "/staff/orders?view=pick", "orders.view"], ["overdue", "Orders waiting over 2 days", "/staff/orders?view=overdue", "orders.view"], ["packed", "Parcels to dispatch", "/staff/orders?view=packed", "orders.view"], ["held", "Orders on hold", "/staff/orders?view=held", "orders.view"], ["trouble", "Delivery problems", "/staff/orders?view=trouble", "orders.view"],
    ["returns", "Open returns", "/staff/returns", "returns.manage"], ["refunds", "Refunds to approve", "/staff/refunds", "refund.approve"], ["stuck", "Refunds failed or unconfirmed", "/staff/refunds", "refund.approve"], ["cases", "Open support cases", "/staff/support", "support.manage"],
    ["low", "Items low on stock", "/staff/stock?view=low", null], ["pos", "Purchase orders to approve", "/staff/purchasing", "purchasing.approve"], ["payouts", "Payout differences", "/staff/finance", "finance.manage"], ["jobs", "Background jobs stuck or failed", "/staff/system", "system.manage"]];
  const mine = q.filter((x) => !x[3] || can(u.role, x[3])).map((x) => ({ n: Number(n[x[0]]), label: x[1], href: x[2] }));
  const todo = mine.filter((x) => x.n), clear = mine.filter((x) => !x.n);
  return <><h1 className="mb-6">Today</h1>
    {todo.length ? <ul>{todo.map((x) => <li key={x.label} className="flex items-baseline gap-4 border-b border-light py-3"><span className="w-14 text-right text-2xl font-bold tabular-nums">{x.n}</span><Link href={x.href}>{x.label}</Link></li>)}</ul> : <p>Nothing needs attention.</p>}
    {todo.length > 0 && clear.length > 0 && <p className="mt-6 text-dark">All clear: {clear.map((x) => x.label.toLowerCase()).join(", ")}.</p>}</>;
}
