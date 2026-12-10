import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { Badge, Table } from "@/components/ui";
import { db } from "@/db";
import { supportCases, users } from "@/db/schema";
import { formatDateTime } from "@/lib/core";
import { requireStaff } from "@/lib/session";
export const metadata = { title: "Support" };
export default async function Support({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireStaff("support.manage");
  const { q } = await searchParams, like = `%${q ?? ""}%`;
  const rows = await db.select({ c: supportCases, who: users.name }).from(supportCases).leftJoin(users, eq(users.id, supportCases.assigneeId)).where(q ? sql`${supportCases.subject} ilike ${like} or ${supportCases.email} ilike ${like} or ${supportCases.orderNumber} ilike ${like}` : undefined).orderBy(sql`case ${supportCases.status} when 'open' then 0 when 'waiting' then 1 else 2 end`, supportCases.createdAt).limit(200);
  return <><h1 className="mb-4">Support</h1><form className="mb-6 flex max-w-md gap-3"><input className="input" type="search" name="q" defaultValue={q} aria-label="Search by subject, email or order" /><button className="btn-2">Search</button></form><Table empty="No cases" head={["Subject", "Customer", "Order", "Assigned to", "Received", "Status"]} rows={rows.map(({ c, who }) => [<Link key="l" href={`/staff/support/${c.id}`}>{c.subject}</Link>, c.email, c.orderNumber ?? "None", who ?? "Nobody", formatDateTime(c.createdAt), <Badge key="b" s={c.status} />])} /></>;
}
