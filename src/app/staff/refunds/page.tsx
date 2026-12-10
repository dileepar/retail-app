import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { ActionForm } from "@/components/action-form";
import { Badge, Hidden, Money, Section, Table } from "@/components/ui";
import { db } from "@/db";
import { orders, refunds, users } from "@/db/schema";
import { formatDate } from "@/lib/core";
import { requireStaff } from "@/lib/session";
import { refundDecide } from "../actions";
export const metadata = { title: "Refunds" };
export default async function Refunds() {
  await requireStaff("refund.approve");
  const rows = await db.select({ r: refunds, number: orders.number, who: users.name }).from(refunds).innerJoin(orders, eq(orders.id, refunds.orderId)).leftJoin(users, eq(users.id, refunds.requestedBy)).orderBy(desc(refunds.createdAt)).limit(200);
  const wait = rows.filter((x) => x.r.status === "requested"), rest = rows.filter((x) => x.r.status !== "requested"), link = (x: (typeof rows)[number]) => <Link href={`/staff/orders/${x.r.orderId}`}>{x.number}</Link>;
  return <><h1>Refunds</h1><Section title="Waiting for approval"><Table empty="No refunds to approve" head={["Order", "Reason", "Requested by", "Amount", "Decision"]} rows={wait.map((x) => [link(x), x.r.reason, x.who ?? "Guest customer", <Money key="m" v={x.r.amount} />, <div key="d" className="flex flex-wrap gap-3"><ActionForm action={refundDecide} submit="Approve refund" variant="btn-2"><Hidden id={x.r.id} approve="true" /></ActionForm><ActionForm action={refundDecide} submit="Decline" variant="btn-3"><Hidden id={x.r.id} approve="false" /></ActionForm></div>])} /></Section>
    <Section title="History"><Table head={["Order", "Reason", "Date", "Status", "Amount"]} rows={rest.map((x) => [link(x), <>{x.r.reason}{x.r.error && <span className="block text-error">{x.r.error}</span>}</>, formatDate(x.r.createdAt), <Badge key="b" s={x.r.status} />, <Money key="m" v={x.r.amount} />])} /></Section></>;
}
