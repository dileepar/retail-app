import { beforeAll, beforeEach, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import * as t from "@/db/schema";
import type { Actor } from "@/modules/audit";
import { applyImport, listStorefront, previewImport, setPrice } from "@/modules/catalog";
import { cartView, setItem } from "@/modules/cart";
import { createExport, importPayout, salesReport, stockReport } from "@/modules/finance";
import { dispatchShipment, packShipment, updateShipment } from "@/modules/fulfilment";
import { countStock, receiveStock } from "@/modules/inventory";
import { runNextJob } from "@/modules/jobs";
import { cancelLines, expireOrders, placeOrder, setHold, startPayment } from "@/modules/orders";
import { processEvent, reconcilePayment, recordEvent } from "@/modules/payments";
import { can, ROLES } from "@/modules/permissions";
import { sandbox } from "@/modules/provider";
import { addInvoice, advancePo, createPo, receivePo, setPoLine } from "@/modules/purchasing";
import { decideRefund, openRefund, reconcileRefunds } from "@/modules/refunds";
import { decideReturn, inspectReturn, refundReturn, replaceReturn, requestReturn } from "@/modules/returns";

let A: Actor, B: Actor, v1: string, v2: string, delivery: string;
const addr = { name: "T", phone: "1", line1: "1 St", city: "C", postcode: "1", country: "US" };
const uid = () => crypto.randomUUID();

beforeAll(async () => {
  await db.insert(t.locations).values({ code: "MAIN", name: "Main" });
  const [tax] = await db.insert(t.taxCategories).values({ name: "Std", rateBps: 1000 }).returning();
  const [p] = await db.insert(t.products).values({ slug: "p", name: "Mug", taxCategoryId: tax.id, status: "published" }).returning();
  const vs = await db.insert(t.variants).values([{ productId: p.id, sku: "A1", name: "Blue" }, { productId: p.id, sku: "B1", name: "Red" }]).returning();
  [v1, v2] = vs.map((v) => v.id);
  const us = await db.insert(t.users).values(["a", "b"].map((n) => ({ email: `${n}@x.test`, name: n, passwordHash: "x", kind: "staff" as const, role: "admin" }))).returning();
  [A, B] = us.map((u) => ({ id: u.id, label: u.email }));
  delivery = (await db.insert(t.deliveryMethods).values({ name: "Std", description: "", price: 500 }).returning())[0].id;
});
/** Fresh prices and 10 units of each item for every test. */
beforeEach(async () => {
  await db.update(t.orders).set({ status: "cancelled" }).where(eq(t.orders.status, "pending_payment"));
  await db.transaction(async (tx) => {
    for (const v of [v1, v2]) {
      await tx.execute(sql`update stock_levels set on_hand = 0, reserved = 0, quarantined = 0 where variant_id = ${v}`);
      await tx.execute(sql`delete from stock_movements where variant_id = ${v}`);
      await tx.execute(sql`delete from reservations where variant_id = ${v}`);
      await receiveStock(tx, A, { variantId: v, qty: 10, unitCost: 400, reason: "test", sourceType: "test", sourceId: "t" });
      await setPrice(tx, A, v, 1000);
    }
  });
});
const newCart = async (items: [string, number][]) => {
  const [c] = await db.insert(t.carts).values({ tokenHash: uid() }).returning();
  for (const [v, q] of items) await setItem(c.id, v, q, "set");
  return c.id;
};
const checkout = async (cartId: string, key = uid(), total?: number) =>
  placeOrder({ cartId, userId: null, email: "c@x.test", address: addr, deliveryId: delivery, idempotencyKey: key, expectedTotal: total ?? (await cartView(db, cartId, delivery)).totals.total });
const order = async (id: string) => (await db.select().from(t.orders).where(eq(t.orders.id, id)))[0];
const linesOf = (id: string) => db.select().from(t.orderLines).where(eq(t.orderLines.orderId, id)).orderBy(t.orderLines.sku);
const level = async (v: string) => (await db.select().from(t.stockLevels).where(eq(t.stockLevels.variantId, v)))[0];
const payOf = async (id: string) => (await db.select().from(t.payments).where(eq(t.payments.orderId, id)))[0];
const callback = async (id: string, status: "pending" | "succeeded" | "failed" = "succeeded", eventId = uid()) => {
  const p = await payOf(id);
  await recordEvent({ id: eventId, ref: p.providerRef!, status, amount: p.amount, currency: "USD" });
  const [e] = await db.select().from(t.paymentEvents).where(eq(t.paymentEvents.eventId, eventId));
  await processEvent(e.id);
};
const paid = async (items: [string, number][]) => { const o = await checkout(await newCart(items)); await startPayment(o.id); await callback(o.id); return order(o.id); };
const ship = async (id: string, want?: { lineId: string; qty: number }[]) => {
  const w = want ?? (await linesOf(id)).map((l) => ({ lineId: l.id, qty: l.qty }));
  const s = await packShipment(A, id, w, uid()); await dispatchShipment(A, s!.id, "Post", "T1"); return s!.id;
};
const drain = async () => { while (await runNextJob()); };
const settled = async <T>(ps: Promise<T>[]) => (await Promise.allSettled(ps)).filter((r) => r.status === "fulfilled").length;

test("two buyers request the final unit: one wins", async () => {
  await db.transaction((tx) => countStock(tx, A, v1, 1, "test"));
  const carts = await Promise.all([newCart([[v1, 1]]), newCart([[v1, 1]])]);
  expect(await settled(carts.map((c) => checkout(c, uid(), 1600)))).toBe(1);
  expect(await level(v1)).toMatchObject({ onHand: 1, reserved: 1 });
});
test("checkout submitted twice creates one order", async () => {
  const c = await newCart([[v1, 1]]), key = uid();
  const [a, b] = await Promise.all([checkout(c, key, 1600), checkout(c, key, 1600)]);
  expect(a.id).toBe(b.id); expect((await level(v1)).reserved).toBe(1);
  const urls = await Promise.all([startPayment(a.id), startPayment(a.id)]);
  expect(urls[0]).toBe(urls[1]);
});
test("another cart cannot reuse someone's checkout key", async () => {
  const key = uid(); await checkout(await newCart([[v1, 1]]), key);
  await expect(checkout(await newCart([[v1, 1]]), key)).rejects.toThrow("already been used");
});
test("a changed price stops checkout and the buyer is told", async () => {
  const c = await newCart([[v1, 1]]);
  await db.transaction((tx) => setPrice(tx, A, v1, 1200));
  await expect(checkout(c, uid(), 1600)).rejects.toThrow("total has changed");
});
test("duplicate and reordered callbacks apply once", async () => {
  const o = await checkout(await newCart([[v1, 2]])); await startPayment(o.id);
  await callback(o.id, "succeeded", "evt-" + o.id); await callback(o.id, "succeeded", "evt-" + o.id);
  await callback(o.id); await callback(o.id, "failed"); await callback(o.id, "pending");
  expect(await order(o.id)).toMatchObject({ status: "confirmed", paymentStatus: "paid" });
  expect((await level(v1)).reserved).toBe(2);
});
test("declined payment can be tried again", async () => {
  const o = await checkout(await newCart([[v1, 1]])); const u1 = await startPayment(o.id); await callback(o.id, "failed");
  expect((await order(o.id)).status).toBe("pending_payment");
  expect(await startPayment(o.id)).not.toBe(u1);
});
test("missing callback is recovered by asking the provider", async () => {
  const o = await checkout(await newCart([[v1, 1]])); await startPayment(o.id);
  const p = await payOf(o.id);
  await db.update(t.sandboxTransactions).set({ status: "succeeded" }).where(eq(t.sandboxTransactions.ref, p.providerRef!));
  await reconcilePayment(p.id); await reconcilePayment(p.id);
  expect((await order(o.id)).status).toBe("confirmed");
});
test("wrong amount and high value orders are held", async () => {
  const o = await checkout(await newCart([[v1, 1]])); await startPayment(o.id); const p = await payOf(o.id);
  await recordEvent({ id: uid(), ref: p.providerRef!, status: "succeeded", amount: 1, currency: "USD" }); await drain();
  expect((await order(o.id)).status).toBe("on_hold");
  await db.transaction((tx) => setPrice(tx, A, v1, 60000));
  const big = await paid([[v1, 1]]);
  expect(big.status).toBe("on_hold");
  await setHold(A, big.id, false, "checked"); expect((await order(big.id)).status).toBe("confirmed");
});
const expire = async (id: string) => { await db.update(t.orders).set({ reservedUntil: new Date(0) }).where(eq(t.orders.id, id)); await expireOrders(); };
test("expiry releases stock; late payment takes it again or is held for refund", async () => {
  const o = await checkout(await newCart([[v1, 6]])); await startPayment(o.id); await expire(o.id);
  expect((await order(o.id)).status).toBe("cancelled"); expect((await level(v1)).reserved).toBe(0);
  await callback(o.id);
  expect(await order(o.id)).toMatchObject({ status: "on_hold", paymentStatus: "paid" }); expect((await level(v1)).reserved).toBe(6);
  const late = await checkout(await newCart([[v2, 6]])); await startPayment(late.id); await expire(late.id);
  await paid([[v2, 6]]); await callback(late.id);
  expect((await order(late.id)).holdReason).toContain("stock is gone"); expect((await level(v2)).reserved).toBe(6);
  await expect(setHold(A, late.id, false, "x")).rejects.toThrow();
  const r = await db.transaction(async (tx) => openRefund(tx, A, { orderId: late.id, lines: (await linesOf(late.id)).map((l) => ({ lineId: l.id, qty: l.qty })), includeShipping: true, reason: "late", key: uid() }));
  expect(r!.amount).toBe(late.total);
  await decideRefund(B, r!.id, true); await drain();
  expect(await order(late.id)).toMatchObject({ status: "cancelled", paymentStatus: "refunded" });
});
test("cancellation racing dispatch: exactly one wins", async () => {
  const o = await paid([[v1, 2]]); const [l] = await linesOf(o.id);
  const n = await settled([packShipment(A, o.id, [{ lineId: l.id, qty: 2 }], uid()), cancelLines(B, o.id, "all", "race")] as Promise<unknown>[]);
  expect(n).toBe(1);
});
test("partial shipment, cancel the remainder, complete", async () => {
  const o = await paid([[v1, 3], [v2, 1]]); const [l1, l2] = await linesOf(o.id);
  const s = await ship(o.id, [{ lineId: l1.id, qty: 2 }]);
  expect((await order(o.id)).fulfilmentStatus).toBe("partial");
  await cancelLines(A, o.id, [{ lineId: l1.id, qty: 1 }, { lineId: l2.id, qty: 1 }], "no longer wanted");
  expect(await level(v1)).toMatchObject({ onHand: 8, reserved: 0 });
  const [r] = await db.select().from(t.refunds).where(eq(t.refunds.orderId, o.id));
  expect(r.amount).toBe(2200);
  await updateShipment(A, s, "exception", "address problem"); await updateShipment(A, s, "delivered", "");
  expect((await order(o.id)).status).toBe("completed");
});
test("overlapping refunds stay within quantity and money", async () => {
  const o = await paid([[v1, 2]]); const [l] = await linesOf(o.id);
  const go = () => db.transaction((tx) => openRefund(tx, A, { orderId: o.id, lines: [{ lineId: l.id, qty: 2 }], includeShipping: true, reason: "x", key: uid() }));
  expect(await settled([go(), go(), go()])).toBe(1);
  const [r] = await db.select().from(t.refunds).where(eq(t.refunds.orderId, o.id));
  expect(r.amount).toBe(2700);
  await decideRefund(B, r.id, false); await go(); // rejected refunds free the amount again
});
test("provider times out after accepting a refund: recorded as uncertain, paid once", async () => {
  const o = await paid([[v1, 1]]); const [l] = await linesOf(o.id);
  const r = (await db.transaction((tx) => openRefund(tx, A, { orderId: o.id, lines: [{ lineId: l.id, qty: 1 }], includeShipping: false, reason: "x", key: uid() })))!;
  await decideRefund(B, r.id, true);
  const real = sandbox.refund;
  sandbox.refund = async function (i) { await real.call(sandbox, i); throw new Error("timeout"); };
  await drain(); sandbox.refund = real;
  const get = async () => (await db.select().from(t.refunds).where(eq(t.refunds.id, r.id)))[0].status;
  expect(await get()).toBe("pending_confirmation");
  await reconcileRefunds(); await reconcileRefunds();
  expect(await get()).toBe("confirmed");
  expect((await db.select().from(t.sandboxTransactions).where(eq(t.sandboxTransactions.key, r.operationKey))).length).toBe(1);
  expect((await order(o.id)).paymentStatus).toBe("partially_refunded");
});
test("large refunds need a second person", async () => {
  await db.transaction((tx) => setPrice(tx, A, v1, 12000));
  const o = await paid([[v1, 1]]); const [l] = await linesOf(o.id);
  const r = (await db.transaction((tx) => openRefund(tx, A, { orderId: o.id, lines: [{ lineId: l.id, qty: 1 }], includeShipping: false, reason: "x", key: uid() })))!;
  await expect(decideRefund(A, r.id, true)).rejects.toThrow("someone else");
  await decideRefund(B, r.id, true);
});
test("worker stops after a commit: the job is taken over and applied once", async () => {
  const o = await checkout(await newCart([[v1, 1]])); await startPayment(o.id); const p = await payOf(o.id);
  await recordEvent({ id: uid(), ref: p.providerRef!, status: "succeeded", amount: p.amount, currency: "USD" });
  await db.execute(sql`update jobs set status = 'running', locked_at = now() - interval '5 minutes' where type = 'payment.event' and status = 'queued'`);
  await drain();
  expect((await order(o.id)).status).toBe("confirmed");
});
test("return one unit, quarantine it, refund once", async () => {
  const o = await paid([[v1, 3]]); await ship(o.id); const [l] = await linesOf(o.id);
  const r = await requestReturn(A, { orderId: o.id, lines: [{ lineId: l.id, qty: 1 }], reason: "Damaged", note: "", key: uid() });
  await decideReturn(A, r!.id, "authorized"); await decideReturn(A, r!.id, "received");
  const rl = (await db.select().from(t.returnLines).where(eq(t.returnLines.returnId, r!.id)))[0];
  expect(await settled([inspectReturn(A, r!.id, { [rl.id]: "quarantine" }), inspectReturn(B, r!.id, { [rl.id]: "restock" })])).toBe(1);
  const s = await level(v1); expect(s.onHand + s.quarantined).toBe(8);
  expect(await settled([refundReturn(A, r!.id, false), refundReturn(B, r!.id, false)])).toBe(1);
  expect((await db.select().from(t.refunds).where(eq(t.refunds.orderId, o.id))).map((x) => x.amount)).toEqual([1100]);
  await expect(requestReturn(A, { orderId: o.id, lines: [{ lineId: l.id, qty: 3 }], reason: "x", note: "", key: uid() })).rejects.toThrow("Only 2");
});
test("replacement is a linked free order with its own stock", async () => {
  const o = await paid([[v1, 1]]); await ship(o.id); const [l] = await linesOf(o.id);
  const r = await requestReturn(A, { orderId: o.id, lines: [{ lineId: l.id, qty: 1 }], reason: "x", note: "", key: uid() });
  await decideReturn(A, r!.id, "authorized"); await decideReturn(A, r!.id, "received");
  const rl = (await db.select().from(t.returnLines).where(eq(t.returnLines.returnId, r!.id)))[0];
  await inspectReturn(A, r!.id, { [rl.id]: "write_off" });
  const n = await replaceReturn(A, r!.id);
  expect(n).toMatchObject({ replacementOf: o.id, total: 0, status: "confirmed" }); expect(await level(v1)).toMatchObject({ onHand: 9, reserved: 1 });
  await ship(n.id); expect((await level(v1)).onHand).toBe(8);
});
test("late returns are refused for customers", async () => {
  const o = await paid([[v1, 1]]); await ship(o.id); const [l] = await linesOf(o.id);
  await db.update(t.shipments).set({ shippedAt: new Date(Date.now() - 40 * 864e5) }).where(eq(t.shipments.orderId, o.id));
  await expect(requestReturn(A, { orderId: o.id, lines: [{ lineId: l.id, qty: 1 }], reason: "x", note: "", key: uid() })).rejects.toThrow("has ended");
});
test("purchase order in two deliveries with a rejected unit", async () => {
  const [s] = await db.insert(t.suppliers).values({ name: uid() }).returning();
  const po = await createPo(A, s.id, null); await setPoLine(A, po.id, v1, 10, 600); await advancePo(A, po.id, "submitted");
  await expect(advancePo(A, po.id, "approved")).rejects.toThrow("Someone other");
  await advancePo(B, po.id, "approved");
  const [l] = await db.select().from(t.poLines).where(eq(t.poLines.poId, po.id)); const key = uid();
  await receivePo(A, po.id, [{ lineId: l.id, accepted: 4, rejected: 1 }], key); await receivePo(A, po.id, [{ lineId: l.id, accepted: 4, rejected: 1 }], key);
  expect(await level(v1)).toMatchObject({ onHand: 14, quarantined: 1 });
  expect((await stockReport()).find((x) => x.id === v1)!.incoming).toBe(6);
  await expect(receivePo(A, po.id, [{ lineId: l.id, accepted: 7, rejected: 0 }], uid())).rejects.toThrow("Only 6");
  await receivePo(A, po.id, [{ lineId: l.id, accepted: 6, rejected: 0 }], uid());
  expect((await db.select().from(t.purchaseOrders).where(eq(t.purchaseOrders.id, po.id)))[0].status).toBe("received");
  expect((await db.select().from(t.variants).where(eq(t.variants.id, v1)))[0].avgCost).toBe(500);
  await addInvoice(A, po.id, "I1", 6000); await expect(addInvoice(A, po.id, "I1", 6000)).rejects.toThrow();
});
test("history survives price and name changes", async () => {
  const o = await paid([[v1, 1]]);
  await db.transaction((tx) => setPrice(tx, A, v1, 9999));
  await db.update(t.products).set({ name: "Renamed" }).where(eq(t.products.slug, "p"));
  const [l] = await linesOf(o.id); expect(l).toMatchObject({ description: "Mug – Blue", unitPrice: 1000, total: 1100 });
  await db.update(t.products).set({ name: "Mug" }).where(eq(t.products.slug, "p"));
  const r = await db.transaction((tx) => openRefund(tx, A, { orderId: o.id, lines: [{ lineId: l.id, qty: 1 }], includeShipping: false, reason: "x", key: uid() })); expect(r!.amount).toBe(1100);
});
test("coupon usage limit holds under load", async () => {
  const [p] = await db.insert(t.promotions).values({ name: "One", code: "ONE", type: "percent", value: 50, startsAt: new Date(0), usageLimit: 1 }).returning();
  const carts = await Promise.all([newCart([[v1, 1]]), newCart([[v1, 1]])]);
  for (const c of carts) await db.update(t.carts).set({ coupon: "ONE" }).where(eq(t.carts.id, c));
  const total = (await cartView(db, carts[0], delivery)).totals.total;
  expect(await settled(carts.map((c) => checkout(c, uid(), total)))).toBe(1);
  expect((await db.select().from(t.promotions).where(eq(t.promotions.id, p.id)))[0].usedCount).toBe(1);
});
test("import is safe to repeat and reports bad rows", async () => {
  const raw: Record<string, string>[] = [{ sku: "NEW1", product: "Lamp", price: "20.00", opening_stock: "5", unit_cost: "8.00", category: "Lighting" }, { sku: "NEW1", product: "Lamp", price: "1" }, { sku: "NEW2", product: "Lamp", price: "abc" }];
  const p = await previewImport(db, raw); expect([p.ok.length, p.errors.length]).toEqual([1, 2]);
  for (let i = 0; i < 2; i++) await db.transaction((tx) => applyImport(tx, A, p.ok));
  const [v] = await db.select().from(t.variants).where(eq(t.variants.sku, "NEW1"));
  expect((await level(v.id)).onHand).toBe(5); expect((await db.select().from(t.prices).where(eq(t.prices.variantId, v.id))).length).toBe(1);
});
test("storefront list, payout matching and one-time export", async () => {
  expect((await listStorefront({ q: "mug" })).items[0]).toMatchObject({ slug: "p", available: 20 });
  expect((await listStorefront({ q: "100%" })).items.length).toBe(0);
  const o = await paid([[v1, 1]]); const p = await payOf(o.id);
  await importPayout(A, "PO-1", new Date(), [{ type: "charge", reference: p.providerRef!, amount: "16.00", fee: "0.76" }, { type: "charge", reference: "nope", amount: "1.00" }]);
  expect((await db.select().from(t.payoutLines)).map((l) => l.status).sort()).toEqual(["exception", "matched"]);
  await expect(importPayout(A, "PO-1", new Date(), [{ type: "charge", reference: "z", amount: "1" }])).rejects.toThrow("already");
  expect(await settled([createExport(A), createExport(B)])).toBe(1);
  expect((await salesReport(new Date(0), new Date(Date.now() + 1000))).orders).toBeGreaterThan(5);
});
test("stock always equals the sum of its movements", async () => {
  const o = await paid([[v1, 2]]); await ship(o.id);
  const [m] = await db.execute<Record<string, string>>(sql`select sum(on_hand) a, sum(reserved) b, sum(quarantined) c from stock_movements where variant_id = ${v1}`);
  const s = await level(v1); expect([m.a, m.b, m.c].map(Number)).toEqual([s.onHand, s.reserved, s.quarantined]);
});
test("roles limit what staff can do", () => {
  expect(can("support", "price.edit")).toBe(false); expect(can("support", "refund.approve")).toBe(false); expect(can(null, "orders.view")).toBe(false);
  expect(Object.keys(ROLES).every((r) => r === "admin" || !can(r, "staff.manage"))).toBe(true);
});
