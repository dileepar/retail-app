import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Badge, Table } from "@/components/ui";
import { db } from "@/db";
import { orders, returns } from "@/db/schema";
import { formatDate } from "@/lib/core";
import { requireStaff } from "@/lib/session";
export const metadata = { title: "Returns" };
export default async function Returns() {
  await requireStaff("returns.manage");
  const rows = await db.select().from(returns).innerJoin(orders, eq(orders.id, returns.orderId)).orderBy(desc(returns.createdAt)).limit(200);
  return <><h1 className="mb-4">Returns</h1><Table empty="No returns yet" head={["Return", "Customer", "Requested", "Status"]} rows={rows.map(({ returns: r, orders: o }) => [<Link key="l" href={`/staff/returns/${r.id}`}>Order {o.number}: {r.reason}</Link>, o.email, formatDate(r.createdAt), <Badge key="b" s={r.status} />])} /></>;
}
