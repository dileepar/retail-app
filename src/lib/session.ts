import "server-only";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { carts, orders, sessions, users } from "@/db/schema";
import { can, type Permission } from "@/modules/permissions";
import { mergeCart } from "@/modules/cart";
import { config } from "./config";
import { fail } from "./core";
import { safeEqual, sha256, token } from "./crypto";

const cookie = (days: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: config.appUrl.startsWith("https"), path: "/", maxAge: days * 86400 });

export const getSession = cache(async () => {
  const sid = (await cookies()).get("sid")?.value;
  if (!sid) return null;
  const [r] = await db.select().from(sessions).innerJoin(users, eq(users.id, sessions.userId)).where(and(eq(sessions.id, sha256(sid)), gt(sessions.expiresAt, new Date()), eq(users.active, true)));
  if (!r) return null;
  const needsMfa = r.users.kind === "staff" && (config.staffMfaRequired || r.users.totpEnabled);
  return { id: r.sessions.id, user: r.users, needsMfa, ready: !needsMfa || r.sessions.mfaPassed };
});
export async function createSession(userId: string, kind: "customer" | "staff") {
  const jar = await cookies(), days = kind === "staff" ? 0.5 : 30, sid = token();
  await db.insert(sessions).values({ id: sha256(sid), userId, expiresAt: new Date(Date.now() + days * 864e5) });
  jar.set("sid", sid, cookie(days));
  const guest = await guestCart();
  if (guest && kind === "customer") { await mergeCart(guest, userId); jar.delete("cart"); }
}
export async function endSession() {
  const jar = await cookies(), sid = jar.get("sid")?.value;
  if (sid) await db.delete(sessions).where(eq(sessions.id, sha256(sid)));
  jar.delete("sid");
}
async function guestCart() {
  const t = (await cookies()).get("cart")?.value;
  if (!t) return null;
  return (await db.select({ id: carts.id }).from(carts).where(and(eq(carts.tokenHash, sha256(t)), isNull(carts.userId))))[0]?.id ?? null;
}
export const cartId = cache(async (): Promise<string | null> => {
  const s = await getSession();
  if (s) return (await db.select({ id: carts.id }).from(carts).where(eq(carts.userId, s.user.id)))[0]?.id ?? null;
  return guestCart();
});
/** Only call from actions, because it may set a cookie. */
export async function ensureCart(): Promise<string> {
  const have = await cartId();
  if (have) return have;
  const s = await getSession();
  if (s) {
    await db.insert(carts).values({ userId: s.user.id }).onConflictDoNothing();
    return (await db.select({ id: carts.id }).from(carts).where(eq(carts.userId, s.user.id)))[0].id;
  }
  const t = token();
  const [c] = await db.insert(carts).values({ tokenHash: sha256(t) }).returning();
  (await cookies()).set("cart", t, cookie(60));
  return c.id;
}
export async function requireCustomer(next: string) {
  const s = await getSession();
  if (!s) redirect(`/login?next=${encodeURIComponent(next)}`);
  return s.user;
}
export async function requireStaff(perm?: Permission) {
  const s = await getSession();
  if (!s) redirect("/login?next=/staff");
  if (s.user.kind !== "staff") notFound();
  if (!s.ready) redirect("/login/mfa");
  if (perm && !can(s.user.role, perm)) notFound();
  return s.user;
}
/** The owner, or whoever holds the emailed link. Anyone else is told it doesn't exist. */
export async function findOrderFor(number: string, t?: string) {
  const [o] = await db.select().from(orders).where(eq(orders.number, number.toUpperCase()));
  if (!o) return null;
  const s = await getSession();
  if (s && o.userId === s.user.id) return o;
  return t && safeEqual(sha256(t), o.accessHash) ? o : null;
}
export async function rateLimit(key: string, max: number, seconds: number) {
  const until = new Date(Date.now() + seconds * 1000).toISOString();
  const [r] = await db.execute<{ count: number }>(sql`insert into rate_limits (key, count, reset_at) values (${key}, 1, ${until}) on conflict (key) do update set
    count = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end, reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end returning count`);
  if (r.count > max) fail("Too many attempts. Wait a few minutes, then try again");
}
export const clientIp = async () => (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
export const safeNext = (n: string | undefined, fallback: string) => (n && /^\/(?![/\\])/.test(n) ? n : fallback);
