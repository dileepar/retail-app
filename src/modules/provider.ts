import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sandboxTransactions as sx } from "@/db/schema";
import { config } from "@/lib/config";
import { sign, safeEqual, token } from "@/lib/crypto";

export type ProviderEvent = { id: string; ref: string; status: "pending" | "succeeded" | "failed"; amount: number; currency: string };
export type ProviderStatus = "pending" | "succeeded" | "failed" | "unknown";
/** Implement this for the retailer's chosen gateway. Nothing else in the app knows which provider is used. */
export interface PaymentProvider {
  name: string;
  /** Same key must always return the same session. */
  createSession(i: { key: string; amount: number; currency: string; returnUrl: string }): Promise<{ ref: string; url: string }>;
  sessionUrl(ref: string): string;
  getStatus(ref: string): Promise<ProviderStatus>;
  /** Must be idempotent on key. May throw after the provider accepted the work: treat that as uncertain. */
  refund(i: { key: string; chargeRef: string; amount: number; currency: string }): Promise<ProviderStatus>;
  getRefundStatus(key: string): Promise<ProviderStatus>;
  verify(body: string, signature: string): ProviderEvent | null;
}

const url = (ref: string) => `/sandbox-pay/${ref}`;
export const sandbox: PaymentProvider = {
  name: "sandbox",
  sessionUrl: url,
  async createSession({ key, amount, currency, returnUrl }) {
    await db.insert(sx).values({ ref: `ch_${token().slice(0, 20)}`, kind: "charge", key, amount, currency, status: "pending", returnUrl }).onConflictDoNothing();
    const [t] = await db.select().from(sx).where(eq(sx.key, key));
    return { ref: t.ref, url: url(t.ref) };
  },
  async getStatus(ref) { const [t] = await db.select().from(sx).where(eq(sx.ref, ref)); return t?.status ?? "unknown"; },
  async refund({ key, amount, currency }) {
    await db.insert(sx).values({ ref: `re_${key}`, kind: "refund", key, amount, currency, status: "succeeded" }).onConflictDoNothing();
    return this.getRefundStatus(key);
  },
  async getRefundStatus(key) { const [t] = await db.select().from(sx).where(eq(sx.key, key)); return t?.status ?? "unknown"; },
  verify(body, signature) {
    if (!config.webhookSecret || !signature || !safeEqual(sign(body, config.webhookSecret), signature)) return null;
    try { return JSON.parse(body) as ProviderEvent; } catch { return null; }
  },
};
export function provider(): PaymentProvider {
  if (!config.allowSandbox) throw new Error("No payment provider is configured. Implement PaymentProvider in src/modules/provider.ts");
  return sandbox;
}
