import { client, db } from "@/db";
import { sql } from "drizzle-orm";
import { runNextJob } from "@/modules/jobs";
import { expireOrders } from "@/modules/orders";
import { reconcileOpenPayments } from "@/modules/payments";
import { reconcileRefunds } from "@/modules/refunds";

let stopping = false, lastSweep = 0;
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { stopping = true; });
console.log(JSON.stringify({ level: "info", msg: "worker started" }));
while (!stopping) {
  try {
    while (!stopping && (await runNextJob()));
    if (Date.now() - lastSweep > 15000) {
      lastSweep = Date.now();
      await reconcileOpenPayments(); await reconcileRefunds(); await expireOrders();
      await db.execute(sql`with a as (delete from sessions where expires_at < now()), b as (delete from rate_limits where reset_at < now()) delete from carts where user_id is null and updated_at < now() - interval '60 days'`);
    }
  } catch (e) { console.error(JSON.stringify({ level: "error", msg: "worker loop", error: String(e) })); await Bun.sleep(3000); }
  await Bun.sleep(1000);
}
await client.end();
