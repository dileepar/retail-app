import { and, eq, gte, sql } from "drizzle-orm";
import type { Q, Tx } from "@/db";
import { locations, stockLevels, stockMovements, variants } from "@/db/schema";
import { DomainError, fail } from "@/lib/core";
import { audit, type Actor } from "./audit";

export async function mainLocation(q: Q) {
  const [l] = await q.select().from(locations).where(eq(locations.code, "MAIN"));
  return l ?? fail("Main warehouse is not set up. Run the seed first");
}
type Move = { variantId: string; onHand?: number; reserved?: number; quarantined?: number; reason: string; sourceType: string; sourceId: string; note?: string; unitCost?: number };

/** The only way stock changes. Atomic check-and-update plus a movement record, in the caller's transaction. */
export async function moveStock(tx: Tx, actor: Actor, m: Move) {
  const loc = await mainLocation(tx);
  const d = { onHand: m.onHand ?? 0, reserved: m.reserved ?? 0, quarantined: m.quarantined ?? 0 };
  if (Object.values(d).some((n) => !Number.isInteger(n))) fail("Quantities must be whole numbers");
  if (!d.onHand && !d.reserved && !d.quarantined) return;
  await tx.insert(stockLevels).values({ variantId: m.variantId, locationId: loc.id }).onConflictDoNothing();
  const [row] = await tx.update(stockLevels)
    .set({ onHand: sql`${stockLevels.onHand} + ${d.onHand}`, reserved: sql`${stockLevels.reserved} + ${d.reserved}`, quarantined: sql`${stockLevels.quarantined} + ${d.quarantined}` })
    .where(and(
      eq(stockLevels.variantId, m.variantId), eq(stockLevels.locationId, loc.id),
      gte(sql`${stockLevels.reserved} + ${d.reserved}`, 0), gte(sql`${stockLevels.quarantined} + ${d.quarantined}`, 0),
      gte(sql`${stockLevels.onHand} + ${d.onHand}`, sql`${stockLevels.reserved} + ${d.reserved}`),
    )).returning();
  if (!row) {
    const [v] = await tx.select({ sku: variants.sku }).from(variants).where(eq(variants.id, m.variantId));
    throw new DomainError(`Not enough stock for ${v?.sku ?? "this item"}`);
  }
  await tx.insert(stockMovements).values({ ...d, variantId: m.variantId, locationId: loc.id, reason: m.reason, sourceType: m.sourceType, sourceId: m.sourceId, note: m.note, unitCost: m.unitCost, actorId: actor.id });
  return row;
}
/** Adds sellable units and updates the moving weighted average cost. */
export async function receiveStock(tx: Tx, actor: Actor, m: { variantId: string; qty: number; unitCost: number; reason: string; sourceType: string; sourceId: string }) {
  if (m.qty <= 0) return;
  const [v] = await tx.select().from(variants).where(eq(variants.id, m.variantId)).for("update");
  if (!v) fail("Item not found");
  const row = await moveStock(tx, actor, { variantId: m.variantId, onHand: m.qty, reason: m.reason, sourceType: m.sourceType, sourceId: m.sourceId, unitCost: m.unitCost });
  const before = row!.onHand - m.qty;
  await tx.update(variants).set({ avgCost: Math.round((before * v.avgCost + m.qty * m.unitCost) / row!.onHand) }).where(eq(variants.id, v.id));
}
export async function countStock(tx: Tx, actor: Actor, variantId: string, counted: number, note: string) {
  if (!Number.isInteger(counted) || counted < 0) fail("The count must be 0 or more");
  if (!note.trim()) fail("Give a reason for the count");
  const loc = await mainLocation(tx);
  const [row] = await tx.select().from(stockLevels).where(and(eq(stockLevels.variantId, variantId), eq(stockLevels.locationId, loc.id))).for("update");
  const before = row?.onHand ?? 0;
  if (row && counted < row.reserved) fail(`${row.reserved} units are reserved for orders. Cancel or ship those first`);
  await moveStock(tx, actor, { variantId, onHand: counted - before, reason: "count", sourceType: "count", sourceId: new Date().toISOString(), note });
  await audit(tx, actor, "stock.count", "variant", variantId, { before, counted, note });
}
/** Moves quarantined units to their final place. */
export async function resolveQuarantine(tx: Tx, actor: Actor, variantId: string, qty: number, to: "restock" | "write_off" | "supplier_return", note: string) {
  if (!Number.isInteger(qty) || qty < 1) fail("Quantity must be at least 1");
  if (!note.trim()) fail("Give a reason or reference");
  await moveStock(tx, actor, { variantId, quarantined: -qty, onHand: to === "restock" ? qty : 0, reason: to, sourceType: "quarantine", sourceId: variantId, note });
  await audit(tx, actor, `stock.${to}`, "variant", variantId, { qty, note });
}
