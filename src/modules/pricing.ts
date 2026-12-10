import type { promotions } from "@/db/schema";
import { fail } from "@/lib/core";

export type PriceLine = { variantId: string; qty: number; unitPrice: number; categoryId: string | null; taxRateBps: number };
export type Promo = Pick<typeof promotions.$inferSelect, "id" | "name" | "type" | "value" | "categoryId" | "minSubtotal">;
export type Delivery = { price: number; freeOver: number | null };

/** Splits an amount by weight so the parts always add up exactly (largest remainder). */
export function allocate(amount: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const raw = weights.map((w) => (amount * w) / sum), out = raw.map(Math.floor);
  let left = amount - out.reduce((a, b) => a + b, 0);
  for (const i of raw.map((r, i) => [r - out[i], i] as const).sort((a, b) => b[0] - a[0]).map((x) => x[1])) { if (left-- <= 0) break; out[i]++; }
  return out;
}
const promoDiscount = (p: Promo, lines: PriceLine[]) => {
  const base = lines.filter((l) => !p.categoryId || l.categoryId === p.categoryId).reduce((a, l) => a + l.unitPrice * l.qty, 0);
  if (base === 0 || base < p.minSubtotal) return 0;
  return Math.min(base, p.type === "percent" ? Math.round((base * p.value) / 100) : p.value);
};
/**
 * The one price calculation used by cart, checkout and orders.
 * Policy: prices exclude tax; one promotion applies (the best for the customer), never combined;
 * tax is rounded half up per line on the discounted amount; delivery is not taxed.
 */
export function calculate(lines: PriceLine[], promos: Promo[], delivery?: Delivery) {
  let best: Promo | null = null, discount = 0;
  for (const p of promos) { const d = promoDiscount(p, lines); if (d > discount) { best = p; discount = d; } }
  const shares = allocate(discount, lines.map((l) => (best && (!best.categoryId || best.categoryId === l.categoryId) ? l.unitPrice * l.qty : 0)));
  const out = lines.map((l, i) => {
    const net = l.unitPrice * l.qty - shares[i], tax = Math.round((net * l.taxRateBps) / 10000);
    return { ...l, discount: shares[i], tax, total: net + tax };
  });
  const sum = (f: (l: (typeof out)[number]) => number) => out.reduce((a, l) => a + f(l), 0);
  const subtotal = sum((l) => l.unitPrice * l.qty);
  const shipping = !delivery ? 0 : delivery.freeOver !== null && subtotal - discount >= delivery.freeOver ? 0 : delivery.price;
  const tax = sum((l) => l.tax);
  return { lines: out, promo: best, subtotal, discount, shipping, tax, total: subtotal - discount + shipping + tax };
}
/** Refund for `n` more units of a line. Cumulative, so refunding every unit returns exactly the line total. */
export function lineRefund(line: { qty: number; total: number; qtyRefunded: number }, n: number) {
  if (!Number.isInteger(n) || n < 1 || line.qtyRefunded + n > line.qty) return fail("That quantity is more than what can still be refunded");
  const upTo = (k: number) => Math.floor((line.total * k) / line.qty);
  return upTo(line.qtyRefunded + n) - upTo(line.qtyRefunded);
}
