import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Back, Badge, Hidden, Reveal, Section, Select, Textarea } from "@/components/ui";
import { db } from "@/db";
import { caseMessages, orders, supportCases, users } from "@/db/schema";
import { formatDateTime } from "@/lib/core";
import { requireStaff } from "@/lib/session";
import { caseReply, caseUpdate } from "../../actions";
export const metadata = { title: "Support case" };
const TEMPLATES: [string, string][] = [["Damaged item", "I’m sorry your item arrived damaged. Please open your order, choose Start a return and add a photo. We’ll arrange a replacement or refund straight away."], ["Delayed delivery", "I’m sorry your delivery is late. I’ve asked the carrier what happened and I’ll update you within one working day."]];
export default async function Case({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff("support.manage"); const { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [c] = await db.select().from(supportCases).where(eq(supportCases.id, id)); if (!c) notFound();
  const [msgs, staff, [o]] = await Promise.all([db.select({ m: caseMessages, who: users.name, kind: users.kind }).from(caseMessages).leftJoin(users, eq(users.id, caseMessages.authorId)).where(eq(caseMessages.caseId, id)).orderBy(asc(caseMessages.createdAt)), db.select().from(users).where(eq(users.kind, "staff")), db.select().from(orders).where(eq(orders.number, c.orderNumber ?? ""))]);
  return <><Back href="/staff/support">Support</Back><h1 className="my-3">{c.subject} <Badge s={c.status} /></h1><p>{c.email}</p>{o && <p><Link href={`/staff/orders/${o.id}`}>View order {o.number}</Link>{o.email !== c.email && <strong className="ml-2 text-warning">• This order belongs to a different email. Check who you’re talking to</strong>}</p>}
    <Section title="Messages"><ol className="max-w-2xl space-y-4">{msgs.map(({ m, who, kind }) => <li key={m.id} className={`card ${m.internal ? "bg-lightest" : ""}`}><p className="mb-1 text-dark">{m.internal ? "Internal note, " : ""}{kind === "staff" ? who : "Customer"}, {formatDateTime(m.createdAt)}</p><p className="whitespace-pre-wrap">{m.body}</p></li>)}</ol></Section>
    <Section title="Reply"><div className="max-w-2xl"><Reveal label="Saved replies to copy">{TEMPLATES.map(([t, b]) => <p key={t} className="mb-3"><strong className="block">{t}</strong>{b}</p>)}</Reveal><ActionForm action={caseReply} submit="Save message"><Hidden id={id} /><Textarea label="Message" name="body" hint="Emailed to the customer" /><label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="internal" value="1" className="size-5" />Internal note, don’t email it</label></ActionForm></div></Section>
    <Section title="Manage case"><ActionForm action={caseUpdate} submit="Update case" variant="btn-2" className="max-w-md" key={c.status}><Hidden id={id} /><Select label="Status" name="status" defaultValue={c.status} options={[["open", "Open"], ["waiting", "Waiting for customer"], ["resolved", "Resolved"]]} /><Select label="Assigned to" name="assignee" defaultValue={c.assigneeId ?? ""} options={[["", "Nobody"], ...staff.map((s): [string, string] => [s.id, s.name])]} /></ActionForm></Section></>;
}
