import { and, eq, isNull, lt, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db } from "@/db";
import { emails, jobs } from "@/db/schema";
import { config } from "@/lib/config";
import { audit, type Actor } from "./audit";
import { processEvent } from "./payments";
import { submitRefund } from "./refunds";

export const MAX_ATTEMPTS = 5;
const mailer = config.smtpUrl ? nodemailer.createTransport(config.smtpUrl) : null;
async function sendEmail(id: string) {
  const [e] = await db.select().from(emails).where(and(eq(emails.id, id), isNull(emails.sentAt)));
  if (!e) return;
  if (mailer) await mailer.sendMail({ from: config.mailFrom, to: e.to, subject: e.subject, text: e.body, messageId: `<${e.id}@${new URL(config.appUrl).hostname}>` });
  else console.log(`\n--- email to ${e.to} ---\n${e.subject}\n\n${e.body}\n---`);
  // Bodies can hold sign-in links, so they are cleared once sent.
  await db.update(emails).set({ status: "sent", sentAt: new Date(), body: "" }).where(eq(emails.id, id));
}
const handlers: Record<string, (p: Record<string, string>) => Promise<void>> = {
  "email.send": (p) => sendEmail(p.emailId),
  "payment.event": (p) => processEvent(p.eventRowId),
  "refund.submit": (p) => submitRefund(p.refundId),
};
export async function runNextJob(): Promise<boolean> {
  // A job locked for over two minutes belongs to a worker that died; take it over.
  const [j] = await db.update(jobs).set({ status: "running", lockedAt: new Date(), attempts: sql`${jobs.attempts} + 1` })
    .where(eq(jobs.id, sql`(select id from jobs where (status = 'queued' and run_at <= now()) or (status = 'running' and locked_at < now() - interval '2 minutes') order by run_at limit 1 for update skip locked)`)).returning();
  if (!j) return false;
  try {
    const h = handlers[j.type];
    if (!h) throw new Error(`No handler for ${j.type}`);
    await h(j.payload);
    await db.update(jobs).set({ status: "done", lastError: null }).where(eq(jobs.id, j.id));
  } catch (e) {
    const dead = j.attempts >= MAX_ATTEMPTS;
    await db.update(jobs).set({ status: dead ? "failed" : "queued", lastError: String(e).slice(0, 500), runAt: new Date(Date.now() + 2 ** j.attempts * 5000) }).where(eq(jobs.id, j.id));
    console.error(JSON.stringify({ level: "error", msg: "job failed", job: j.id, type: j.type, attempt: j.attempts, dead, error: String(e) }));
  }
  return true;
}
export async function retryJob(actor: Actor, id: string) {
  await db.update(jobs).set({ status: "queued", attempts: 0, runAt: new Date() }).where(and(eq(jobs.id, id), eq(jobs.status, "failed")));
  await audit(db, actor, "job.retry", "job", id);
}
export const heartbeatAge = () => db.select({ n: sql<string>`count(*)` }).from(jobs).where(and(eq(jobs.status, "queued"), lt(jobs.runAt, new Date(Date.now() - 120000))));
