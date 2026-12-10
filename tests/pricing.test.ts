import { expect, test } from "bun:test";
import { allocate, calculate, lineRefund } from "@/modules/pricing";
import { parseCsv, parseMoney, toCsv } from "@/lib/core";
import { totpNow, newTotpSecret, verifyTotp } from "@/lib/crypto";

const line = (unitPrice: number, qty: number, categoryId: string | null = null) => ({ variantId: "v", qty, unitPrice, categoryId, taxRateBps: 825 });
const promo = (o = {}) => ({ id: "p", name: "P", type: "percent" as const, value: 10, categoryId: null, minSubtotal: 0, ...o });

test("allocation always adds up", () => {
  for (let i = 0; i < 300; i++) { const w = Array.from({ length: 1 + (i % 7) }, (_, k) => (i * 31 + k * 17) % 997 + 1); expect(allocate(i * 13, w).reduce((a, b) => a + b, 0)).toBe(i * 13); }
});
test("the best promotion wins and they never combine", () => {
  const r = calculate([line(1000, 2)], [promo(), promo({ id: "q", type: "fixed", value: 500 })]);
  expect([r.promo?.id, r.discount]).toEqual(["q", 500]);
});
test("category and minimum spend limits apply", () => {
  expect(calculate([line(1000, 1, "a"), line(1000, 1, "b")], [promo({ categoryId: "a" })]).lines.map((l) => l.discount)).toEqual([100, 0]);
  expect(calculate([line(1000, 1)], [promo({ minSubtotal: 1001 })]).discount).toBe(0);
});
test("totals equal lines plus delivery, and free delivery uses the discounted subtotal", () => {
  const r = calculate([line(333, 3), line(1999, 1)], [promo()], { price: 500, freeOver: 2900 });
  expect(r.shipping).toBe(500);
  expect(r.total).toBe(r.lines.reduce((a, l) => a + l.total, 0) + r.shipping);
});
test("refunding units one at a time returns exactly the line total", () => {
  let sum = 0; for (let k = 0; k < 3; k++) sum += lineRefund({ qty: 3, total: 1000, qtyRefunded: k }, 1);
  expect(sum).toBe(1000);
  expect(() => lineRefund({ qty: 3, total: 1000, qtyRefunded: 3 }, 1)).toThrow();
});
test("money, CSV and one-time codes", () => {
  expect(parseMoney("19.99")).toBe(1999); expect(parseMoney("5")).toBe(500); expect(() => parseMoney("1.999")).toThrow(); expect(() => parseMoney("-1")).toThrow();
  expect(parseCsv('a,b\n"x, ""y""",2\n')).toEqual([{ a: 'x, "y"', b: "2" }]);
  expect(toCsv([["=1+1"]])).toBe("'=1+1\n");
  const s = newTotpSecret(), step = verifyTotp(s, totpNow(s), null);
  expect(step).toBeNumber(); expect(verifyTotp(s, totpNow(s), step)).toBeNull();
});
