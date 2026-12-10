import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orderLines, reservations, shipmentLines, shipments, variants } from "@/db/schema";
import { fail } from "@/lib/core";
import { audit, orderEvent, queueEmail, type Actor } from "./audit";
import { moveStock } from "./inventory";
import { accessToken, lockOrder, orderLink, packedQty, refreshFulfilment } from "./orders";

/** Picks and packs a parcel. Any remainder stays open for another parcel. */
export async function packShipment(actor: Actor, orderId: string, want: { lineId: string; qty: number }[], key: string) {
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    const [dup] = await tx.select().from(shipments).where(eq(shipments.operationKey, key));
    if (dup) return dup;
    if (o.status !== "confirmed") fail("Only confirmed orders can be packed. Check if it is on hold or cancelled");
    const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, orderId)), packed = await packedQty(tx, orderId);
    const list = want.filter((w) => w.qty > 0);
    if (!list.length) fail("Choose at least one item to pack");
    for (const w of list) {
      const l = lines.find((x) => x.id === w.lineId) ?? fail("Item not found on this order");
      const left = l.qty - l.qtyCancelled - l.qtyShipped - (packed.get(l.id) ?? 0);
      if (!Number.isInteger(w.qty) || w.qty > left) fail(`Only ${left} of ${l.sku} left to pack`);
    }
    const [s] = await tx.insert(shipments).values({ orderId, operationKey: key }).returning();
    await tx.insert(shipmentLines).values(list.map((w) => ({ shipmentId: s.id, orderLineId: w.lineId, qty: w.qty })));
    await orderEvent(tx, orderId, "fulfilment", "Parcel packed", actor);
    await audit(tx, actor, "shipment.pack", "shipment", s.id, { orderId, list });
    return s;
  });
}
export async function dispatchShipment(actor: Actor, shipmentId: string, carrier: string, tracking: string) {
  if (!carrier.trim()) fail("Enter the carrier");
  await db.transaction(async (tx) => {
    const [peek] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId));
    if (!peek) return fail("Parcel not found");
    const o = await lockOrder(tx, peek.orderId);
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for("update");
    if (s.status === "shipped") return;
    if (s.status !== "packed") fail("This parcel cannot be dispatched");
    if (o.status !== "confirmed") fail("This order is on hold or cancelled, so it cannot be dispatched");
    const lines = await tx.select().from(shipmentLines).innerJoin(orderLines, eq(orderLines.id, shipmentLines.orderLineId)).where(eq(shipmentLines.shipmentId, s.id)).orderBy(asc(orderLines.variantId));
    for (const { shipment_lines: sl, order_lines: l } of lines) {
      const [r] = await tx.select().from(reservations).where(eq(reservations.orderLineId, l.id)).for("update");
      if (!r || r.qty < sl.qty) fail(`${l.sku} has no stock set aside`);
      const [v] = await tx.select().from(variants).where(eq(variants.id, l.variantId));
      await moveStock(tx, actor, { variantId: l.variantId, onHand: -sl.qty, reserved: -sl.qty, reason: "dispatch", sourceType: "shipment", sourceId: s.id, unitCost: v.avgCost });
      await tx.update(reservations).set({ qty: r.qty - sl.qty }).where(eq(reservations.id, r.id));
      await tx.update(orderLines).set({ qtyShipped: l.qtyShipped + sl.qty, costTotal: l.costTotal + sl.qty * v.avgCost }).where(eq(orderLines.id, l.id));
    }
    await tx.update(shipments).set({ status: "shipped", carrier, tracking, shippedAt: new Date() }).where(eq(shipments.id, s.id));
    await refreshFulfilment(tx, o.id);
    await orderEvent(tx, o.id, "delivery", `Parcel sent with ${carrier}${tracking ? `, tracking ${tracking}` : ""}`, actor);
    await audit(tx, actor, "shipment.dispatch", "shipment", s.id, { carrier, tracking });
    await queueEmail(tx, o.email, `Order ${o.number} is on its way`, `Sent with ${carrier}. Tracking: ${tracking || "not available"}.\n\n${orderLink(o, accessToken(o.id))}`, o.id);
  });
}
export async function updateShipment(actor: Actor, shipmentId: string, status: "delivered" | "exception" | "lost" | "voided", note: string) {
  await db.transaction(async (tx) => {
    const [peek] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId));
    if (!peek) return fail("Parcel not found");
    await lockOrder(tx, peek.orderId);
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for("update");
    const allowed = status === "voided" ? s.status === "packed" : ["shipped", "exception", "lost"].includes(s.status);
    if (!allowed) fail(`A ${s.status} parcel cannot be changed to ${status}`);
    if (status !== "delivered" && !note.trim()) fail("Add a note saying what happened and the next step");
    await tx.update(shipments).set({ status, note: note || s.note, deliveredAt: status === "delivered" ? new Date() : null }).where(and(eq(shipments.id, s.id)));
    const msg = { delivered: "Parcel delivered", exception: "There is a problem with a delivery. We are looking into it", lost: "A parcel was reported lost. We will contact you", voided: "Parcel unpacked" }[status];
    await orderEvent(tx, s.orderId, "delivery", msg, actor, status !== "voided");
    if (note) await orderEvent(tx, s.orderId, "delivery", `Note: ${note}`, actor, false);
    await audit(tx, actor, `shipment.${status}`, "shipment", s.id, { note });
    await refreshFulfilment(tx, s.orderId);
  });
}
