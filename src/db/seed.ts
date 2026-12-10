// Safe demonstration data. Running it again changes nothing.
import { hashPassword } from "@/lib/crypto";
import { client, db } from "./index";
import { loadCatalogue } from "./load-catalogue";
import * as t from "./schema";

if (process.env.ALLOW_SANDBOX_PAYMENTS !== "true") { console.error("Refusing to seed: demo accounts must not exist on a live store"); process.exit(1); }
await db.insert(t.locations).values({ code: "MAIN", name: "Main warehouse" }).onConflictDoNothing();
await db.insert(t.taxCategories).values([{ name: "Standard", rateBps: 800 }, { name: "Zero rated", rateBps: 0 }]).onConflictDoNothing();
await db.insert(t.deliveryMethods).values([{ name: "Standard delivery", description: "3 to 5 working days. Free over $75", price: 595, freeOver: 7500 }, { name: "Express delivery", description: "Next working day", price: 1495 }]).onConflictDoNothing();
const passwordHash = await hashPassword("demo-password");
await db.insert(t.users).values([
  ...["admin", "merchandiser", "warehouse", "buyer", "support", "finance"].map((r) => ({ email: `${r}@example.com`, name: `Demo ${r}`, passwordHash, kind: "staff" as const, role: r })),
  { email: "customer@example.com", name: "Demo customer", passwordHash, kind: "customer" as const, role: null },
]).onConflictDoNothing();

const already = (await db.select().from(t.products).limit(1)).length > 0;
if (!already) await db.transaction(async (tx) => {
  await loadCatalogue(tx);
  await tx.insert(t.promotions).values([
    { name: "10% off with WELCOME10", code: "WELCOME10", type: "percent", value: 10, startsAt: new Date() },
    { name: "$15 off orders over $150", type: "fixed", value: 1500, minSubtotal: 15000, startsAt: new Date() },
  ]);
  await tx.insert(t.suppliers).values([{ name: "Demo distributor", email: "orders@distributor.example", terms: "30 days" }]);
  await tx.insert(t.contentPages).values([
    { slug: "delivery", title: "Delivery", body: "Standard delivery takes 3 to 5 working days and is free on larger orders.\n\nExpress delivery arrives the next working day." },
    { slug: "returns", title: "Returns", body: "You can ask to return anything within 30 days of delivery.\n\nOpen your order, choose Start a return, and wait for our email before sending anything back." },
  ]);
});
console.log(already ? "Demo data was already there" : "Demo data loaded");
await client.end();
