import { existsSync } from "node:fs";
import { and, eq, ne, inArray, notInArray } from "drizzle-orm";
import { slugify } from "@/lib/core";
import { audit, SYSTEM } from "@/modules/audit";
import { applyImport, previewImport, setStatus } from "@/modules/catalog";
import type { Tx } from "./index";
import { CATALOGUE } from "./catalogue";
import { products, variants } from "./schema";

/** Loads the catalogue and archives everything else. Archived products stay on past orders. */
export async function loadCatalogue(tx: Tx) {
  const { ok, errors } = await previewImport(tx, CATALOGUE.map((c) => ({ sku: c.sku, product: c.name, variant: "Standard", category: c.category, brand: c.brand, description: c.description, price: String(c.price), opening_stock: c.inStock ? "10" : "0" })));
  if (errors.length) throw new Error(JSON.stringify(errors));
  await applyImport(tx, SYSTEM, ok);
  const brands = [...new Set(CATALOGUE.map((c) => c.brand))], seen = new Map<string, number>(), start = Date.now();
  for (const [i, c] of CATALOGUE.entries()) {
    const rank = seen.get(c.category) ?? 0; seen.set(c.category, rank + 1);
    // Dates are spread out so the newest products come from a mix of categories.
    const [p] = await tx.update(products).set({ image: existsSync(`public/products/photos/${c.sku}.webp`) ? `/products/photos/${c.sku}.webp` : `/products/${c.icon}-${brands.indexOf(c.brand) % 3}.svg`, createdAt: new Date(start - (rank * 100 + i) * 1000) }).where(eq(products.slug, slugify(c.name))).returning();
    await setStatus(tx, SYSTEM, p.id, "published");
  }
  const old = await tx.update(products).set({ status: "archived" }).where(and(ne(products.status, "archived"), notInArray(products.slug, CATALOGUE.map((c) => slugify(c.name))))).returning({ id: products.id });
  if (old.length) await tx.update(variants).set({ active: false }).where(inArray(variants.productId, old.map((o) => o.id)));
  await audit(tx, SYSTEM, "catalogue.replace", "product", "bulk", { loaded: CATALOGUE.length, archived: old.length });
  return { loaded: CATALOGUE.length, archived: old.length };
}
if (import.meta.main) {
  const { client, db } = await import("./index");
  console.log(await db.transaction(loadCatalogue));
  await client.end();
}
