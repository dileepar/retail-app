import { desc, ne, sql } from "drizzle-orm";
import { ActionForm } from "@/components/action-form";
import { Badge, Hidden, Section, Table } from "@/components/ui";
import { db } from "@/db";
import { auditLog, emails, jobs } from "@/db/schema";
import { formatDateTime } from "@/lib/core";
import { requireStaff } from "@/lib/session";
import { jobRetry } from "../actions";
export const metadata = { title: "System" };
export default async function System() {
  await requireStaff("system.manage");
  const [js, log, mail] = await Promise.all([db.select().from(jobs).where(ne(jobs.status, "done")).orderBy(sql`${jobs.status} = 'failed' desc`, jobs.runAt).limit(100), db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(100), db.select({ id: emails.id, to: emails.to, subject: emails.subject, status: emails.status, at: emails.createdAt }).from(emails).orderBy(desc(emails.createdAt)).limit(50)]);
  const stuck = js.some((j) => j.status === "queued" && +j.runAt < Date.now() - 120000);
  return <><h1>System</h1>{stuck && <p role="alert" className="mt-4 rounded-lg border-l-4 border-error bg-lightest p-3"><strong>! The background worker seems to be stopped.</strong> Emails and refunds wait until it runs again. Start it with: bun run worker</p>}
    <Section title="Background jobs"><Table empty="Nothing waiting or failed" head={["Job", "Status", "Attempts", "Error", "Action"]} rows={js.map((j) => [j.type, <Badge key="b" s={j.status} />, j.attempts, <span key="e" className="break-words">{j.lastError}</span>, j.status === "failed" ? <ActionForm key="f" action={jobRetry} submit="Try again" variant="btn-3"><Hidden id={j.id} /></ActionForm> : ""])} /></Section>
    <Section title="Recent activity"><Table caption="Audit log" head={["When", "Who", "Action", "Record", "Details"]} rows={log.map((l) => [formatDateTime(l.createdAt), l.actor, l.action, `${l.entity} ${l.entityId.slice(0, 8)}`, <code key="d" className="break-all text-[0.85em]">{l.data ? JSON.stringify(l.data).slice(0, 200) : ""}</code>])} /></Section>
    <Section title="Emails"><Table empty="No emails yet" head={["When", "To", "Subject", "Status"]} rows={mail.map((m) => [formatDateTime(m.at), m.to, m.subject, <Badge key="b" s={m.status} />])} /></Section></>;
}
