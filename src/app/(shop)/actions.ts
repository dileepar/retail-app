"use server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { addresses, carts, caseMessages, orders, passwordResets, sandboxTransactions, sessions, supportCases, users, type Address } from "@/db/schema";
import { emailOf, int, need, publicAction, quantities, str, uuid } from "@/lib/action";
import { config } from "@/lib/config";
import { fail } from "@/lib/core";
import { hashPassword, newTotpSecret, sha256, sign, token, verifyPassword, verifyTotp } from "@/lib/crypto";
import { savePhoto } from "@/lib/files";
import { cartId, clientIp, createSession, endSession, ensureCart, findOrderFor, getSession, rateLimit, safeNext } from "@/lib/session";
import { audit, queueEmail, type Actor } from "@/modules/audit";
import { setItem } from "@/modules/cart";
import { eligiblePromos } from "@/modules/catalog";
import { accessToken, cancelLines, orderLink, placeOrder, startPayment } from "@/modules/orders";
import { requestReturn } from "@/modules/returns";

const address = (f: FormData): Address => ({ name: need(f, "name", "Full name"), phone: need(f, "phone", "Phone"), line1: need(f, "line1", "Address"), line2: str(f, "line2", 200), city: need(f, "city", "City"), region: str(f, "region", 100), postcode: need(f, "postcode", "Postcode"), country: config.country });
const password = (f: FormData) => { const p = f.get("password"); return typeof p === "string" && p.length >= 10 && p.length <= 200 ? p : fail("Password must be at least 10 characters"); };

// ---------- Cart ----------
export const addToCart = publicAction(async (f) => { await setItem(await ensureCart(), uuid(f, "variant"), Math.max(1, int(f, "qty", "Quantity")), "add"); return "Added to your cart"; });
export const updateCart = publicAction(async (f) => { const c = await cartId(); if (c) await setItem(c, uuid(f, "variant"), int(f, "qty", "Quantity"), "set"); return "Cart updated"; });
export const applyCoupon = publicAction(async (f) => {
  const c = await cartId(); if (!c) return fail("Your cart is empty");
  const code = str(f, "code", 40).toUpperCase();
  if (code && !(await eligiblePromos(db, code)).some((p) => p.code === code)) fail("That code isn’t valid or has ended");
  await db.update(carts).set({ coupon: code || null }).where(eq(carts.id, c));
  return code ? "Code added" : "Code removed";
});

// ---------- Checkout ----------
export const submitOrder = publicAction(async (f) => {
  const c = await cartId(); if (!c) return fail("Your cart is empty");
  const s = await getSession(), a = address(f);
  const o = await placeOrder({ cartId: c, userId: s?.user.id ?? null, email: emailOf(f), address: a, deliveryId: uuid(f, "delivery"), idempotencyKey: uuid(f, "key"), expectedTotal: int(f, "total", "Total") });
  if (s && str(f, "saveAddress")) await db.insert(addresses).values({ userId: s.user.id, data: a });
  if (o.status !== "pending_payment") redirect(`/order/${o.number}?t=${accessToken(o.id)}`);
  redirect(await startPayment(o.id));
});
const mine = async (f: FormData) => (await findOrderFor(str(f, "number"), str(f, "t"))) ?? fail("Order not found");
const shopper = (o: { userId: string | null; email: string }): Actor => ({ id: o.userId, label: `customer ${o.email}` });
export const payNow = publicAction(async (f) => { redirect(await startPayment((await mine(f)).id)); });
export const cancelOrder = publicAction(async (f) => { const o = await mine(f); await cancelLines(shopper(o), o.id, "all", "Cancelled by customer"); return "Your order has been cancelled"; });
export const askReturn = publicAction(async (f) => {
  const o = await mine(f), photo = await savePhoto(f.get("photo"), "returns");
  await requestReturn(shopper(o), { orderId: o.id, lines: quantities(f), reason: need(f, "reason", "Reason"), note: str(f, "note", 2000), key: uuid(f, "key"), file: photo ? { path: photo.name, mime: photo.mime } : undefined });
  return "Return requested. We’ll email you once we’ve looked at it";
});
/** Emails the link instead of showing the order, so a guessed number and email reveal nothing. */
export const findOrder = publicAction(async (f) => {
  const email = emailOf(f); await rateLimit(`track:${await clientIp()}`, 10, 600); await rateLimit(`track:${email}`, 5, 600);
  const [o] = await db.select().from(orders).where(and(eq(orders.number, str(f, "number", 20).toUpperCase()), eq(orders.email, email)));
  if (o) await queueEmail(db, email, `Your link to order ${o.number}`, orderLink(o, accessToken(o.id)), o.id);
  return "If the details match an order, we’ve emailed you a link to it";
});
export const contact = publicAction(async (f) => {
  const email = emailOf(f), s = await getSession(); await rateLimit(`contact:${await clientIp()}`, 5, 600);
  await db.transaction(async (tx) => {
    const [c] = await tx.insert(supportCases).values({ subject: need(f, "subject", "Subject").slice(0, 150), email, userId: s?.user.id, orderNumber: str(f, "order", 20).toUpperCase() || null }).returning();
    await tx.insert(caseMessages).values({ caseId: c.id, authorId: s?.user.id, body: need(f, "message", "Message") });
  });
  return "Message sent. We’ll reply by email";
});

// ---------- Accounts ----------
export const register = publicAction(async (f) => {
  await rateLimit(`register:${await clientIp()}`, 10, 3600);
  const email = emailOf(f), passwordHash = await hashPassword(password(f));
  const [u] = await db.insert(users).values({ email, name: need(f, "name", "Full name").slice(0, 100), passwordHash, marketingOptIn: !!str(f, "optin") }).onConflictDoNothing().returning();
  if (!u) return fail("That email already has an account. Sign in or reset your password");
  await createSession(u.id, "customer");
  redirect(safeNext(str(f, "next"), "/account"));
});
const DUMMY = "00000000000000000000000000000000:" + "00".repeat(32);
export const login = publicAction(async (f) => {
  const email = emailOf(f); await rateLimit(`login:${email}`, 8, 900); await rateLimit(`login-ip:${await clientIp()}`, 50, 900);
  const [u] = await db.select().from(users).where(eq(users.email, email));
  const ok = await verifyPassword(String(f.get("password") ?? ""), u?.passwordHash ?? DUMMY); // same work whether or not the account exists
  if (!u || !ok || !u.active) return fail("Email or password is wrong");
  await createSession(u.id, u.kind);
  if (u.kind === "staff") { await audit(db, { id: u.id, label: u.email }, "staff.login", "user", u.id); redirect(config.staffMfaRequired || u.totpEnabled ? "/login/mfa" : safeNext(str(f, "next"), "/staff")); }
  redirect(safeNext(str(f, "next"), "/account"));
});
export const logout = publicAction(async () => { await endSession(); redirect("/"); });
export const verifyMfa = publicAction(async (f) => {
  const s = await getSession(); if (!s || s.user.kind !== "staff") return fail("Sign in again");
  await rateLimit(`mfa:${s.user.id}`, 8, 900);
  const step = s.user.totpSecret ? verifyTotp(s.user.totpSecret, str(f, "code", 10).replace(/\s/g, ""), s.user.totpLastStep) : null;
  if (!step) return fail("That code is wrong or has expired. Try the newest one");
  await db.update(users).set({ totpEnabled: true, totpLastStep: step }).where(eq(users.id, s.user.id));
  await db.update(sessions).set({ mfaPassed: true }).where(eq(sessions.id, s.id));
  redirect("/staff");
});
export const startMfa = publicAction(async () => {
  const s = await getSession(); if (!s || s.user.kind !== "staff" || s.user.totpEnabled) return fail("Two-step sign-in is already set up");
  await db.update(users).set({ totpSecret: newTotpSecret() }).where(and(eq(users.id, s.user.id), isNull(users.totpSecret)));
  return "Key created";
});
export const forgot = publicAction(async (f) => {
  const email = emailOf(f); await rateLimit(`forgot:${email}`, 3, 3600); await rateLimit(`forgot-ip:${await clientIp()}`, 20, 3600);
  const [u] = await db.select().from(users).where(and(eq(users.email, email), eq(users.active, true)));
  if (u) {
    const t = token();
    await db.insert(passwordResets).values({ tokenHash: sha256(t), userId: u.id, expiresAt: new Date(Date.now() + 36e5) });
    await queueEmail(db, email, "Reset your password", `This link works once, for 1 hour:\n\n${config.appUrl}/reset?token=${t}\n\nIf you didn’t ask for it, ignore this email.`);
  }
  return "If that email has an account, we’ve sent a reset link";
});
export const reset = publicAction(async (f) => {
  const passwordHash = await hashPassword(password(f));
  await db.transaction(async (tx) => {
    const [r] = await tx.update(passwordResets).set({ usedAt: new Date() }).where(and(eq(passwordResets.tokenHash, sha256(str(f, "token"))), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date()))).returning();
    if (!r) return fail("This link has expired or was already used. Request a new one");
    await tx.update(users).set({ passwordHash }).where(eq(users.id, r.userId));
    await tx.delete(sessions).where(eq(sessions.userId, r.userId));
  });
  redirect("/login?reset=1");
});
const me = async () => (await getSession())?.user ?? fail("Sign in again");
export const addAddress = publicAction(async (f) => { await db.insert(addresses).values({ userId: (await me()).id, data: address(f) }); return "Address saved"; });
export const removeAddress = publicAction(async (f) => { await db.delete(addresses).where(and(eq(addresses.id, uuid(f, "id")), eq(addresses.userId, (await me()).id))); return "Address removed"; });
export const savePreferences = publicAction(async (f) => { await db.update(users).set({ marketingOptIn: !!str(f, "optin") }).where(eq(users.id, (await me()).id)); return "Preferences saved"; });

// ---------- Simulated payment provider (test mode only) ----------
export const sandboxPay = publicAction(async (f) => {
  if (!config.allowSandbox) return fail("Not available");
  const ref = str(f, "charge"), outcome = str(f, "outcome");
  const [t] = await db.select().from(sandboxTransactions).where(eq(sandboxTransactions.ref, ref));
  if (!t || t.kind !== "charge") return fail("Payment not found");
  const back = safeNext(t.returnUrl ?? "/", "/");
  if (t.status !== "pending") redirect(back);
  const status = outcome === "decline" ? "failed" : "succeeded";
  const [won] = await db.update(sandboxTransactions).set({ status }).where(and(eq(sandboxTransactions.ref, ref), eq(sandboxTransactions.status, "pending"))).returning();
  if (won && outcome !== "silent") {
    const body = JSON.stringify({ id: `evt_${ref}_${status}`, ref, status, amount: t.amount, currency: t.currency });
    for (let i = 0; i < (outcome === "duplicate" ? 2 : 1); i++)
      await fetch(`${config.appUrl}/api/webhooks/payments`, { method: "POST", body, headers: { "x-signature": sign(body, config.webhookSecret) } });
  }
  redirect(back);
});
