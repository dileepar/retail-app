import type { Q } from "@/db";
import { auditLog, emails, jobs, orderEvents } from "@/db/schema";

export type Actor = { id: string | null; label: string };
export const SYSTEM: Actor = { id: null, label: "system" };

export const audit = (q: Q, actor: Actor, action: string, entity: string, entityId: string, data?: unknown) =>
  q.insert(auditLog).values({ actorId: actor.id, actor: actor.label, action, entity, entityId, data });

/** Queue durable work in the same transaction as the business change that needs it. */
export const enqueue = (q: Q, type: string, payload: Record<string, string>, opts: { dedupeKey?: string; runAt?: Date } = {}) =>
  q.insert(jobs).values({ type, payload, ...opts }).onConflictDoNothing();

export async function queueEmail(q: Q, to: string, subject: string, body: string, orderId?: string) {
  const [e] = await q.insert(emails).values({ to, subject, body, orderId }).returning({ id: emails.id });
  await enqueue(q, "email.send", { emailId: e.id }, { dedupeKey: `email:${e.id}` });
}
export const orderEvent = (q: Q, orderId: string, kind: typeof orderEvents.$inferInsert.kind, message: string, actor: Actor = SYSTEM, isPublic = true) =>
  q.insert(orderEvents).values({ orderId, kind, message, actorId: actor.id, public: isPublic });
