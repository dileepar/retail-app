import Link from "next/link";
import { sql } from "drizzle-orm";
import { Badge, Money, Pager, Table } from "@/components/ui";
import { db } from "@/db";
import { formatDateTime } from "@/lib/core";
import { requireStaff } from "@/lib/session";
export const metadata = { title: "Orders" };
const VIEWS: Record<string, [string, ReturnType<typeof sql>]> = {
  all: ["All orders", sql`true`], pick: ["To pick and pack", sql`o.status='confirmed' and o.fulfilment_status <> 'fulfilled'`], overdue: ["Waiting over 2 days", sql`o.status='confirmed' and o.fulfilment_status <> 'fulfilled' and o.created_at < now() - interval '2 days'`],
  packed: ["To dispatch", sql`exists (select 1 from shipments s where s.order_id=o.id and s.status='packed')`], held: ["On hold", sql`o.status='on_hold'`], unpaid: ["Waiting for payment", sql`o.status='pending_payment'`], trouble: ["Delivery problems", sql`exists (select 1 from shipments s where s.order_id=o.id and s.status in ('exception','lost'))`],
};
export default async function Orders({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireStaff("orders.view");
  const f = await searchParams, view = VIEWS[f.view] ? f.view : "all", page = Math.max(1, parseInt(f.page) || 1), like = f.q ? `%${f.q}%` : null;
  const rows = await db.execute<Record<string, string>>(sql`select o.id, o.number, o.email, o.status, o.payment_status, o.fulfilment_status, o.total, o.created_at, count(*) over () n from orders o where ${VIEWS[view][1]} ${like ? sql`and (o.number ilike ${like} or o.email ilike ${like} or o.address->>'name' ilike ${like})` : sql``} order by o.created_at ${view === "all" ? sql`desc` : sql`asc`} limit 30 offset ${(page - 1) * 30}`);
  return <><h1 className="mb-4">Orders</h1>
    <nav aria-label="Order views" className="mb-4 flex flex-wrap gap-x-5">{Object.entries(VIEWS).map(([k, [l]]) => <Link key={k} className={`plain inline-flex min-h-11 items-center ${k === view ? "font-bold border-b-2 border-primary" : ""}`} aria-current={k === view ? "page" : undefined} href={`/staff/orders?view=${k}`}>{l}</Link>)}</nav>
    <form className="mb-6 flex max-w-md gap-3"><input type="hidden" name="view" value={view} /><input className="input" name="q" type="search" defaultValue={f.q} aria-label="Search by order number, name or email" /><button className="btn-2">Search</button></form>
    <Table caption="Orders" empty="No orders here" head={["Order", "Customer", "Placed", "Order status", "Payment", "Fulfilment", "Total"]} rows={rows.map((o) => [<Link key="l" href={`/staff/orders/${o.id}`}>{o.number}</Link>, o.email, formatDateTime(o.created_at), <Badge key="1" s={o.status} />, <Badge key="2" s={o.payment_status} />, <Badge key="3" s={o.fulfilment_status} />, <Money key="m" v={Number(o.total)} />])} />
    <Pager page={page} pages={Math.ceil(Number(rows[0]?.n ?? 0) / 30)} href={(p) => `/staff/orders?${new URLSearchParams({ ...f, page: String(p) })}`} /></>;
}
