import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { paymentEvents } from "@/db/schema";
import { processEvent, recordEvent } from "@/modules/payments";
import { provider } from "@/modules/provider";
export async function POST(req: Request) {
  const body = await req.text();
  const e = provider().verify(body, req.headers.get("x-signature") ?? "");
  if (!e) return new Response("Bad signature", { status: 400 });
  await recordEvent(e); // durable from here on; the worker retries if the next step fails
  try {
    const [row] = await db.select().from(paymentEvents).where(and(eq(paymentEvents.provider, provider().name), eq(paymentEvents.eventId, e.id)));
    if (row) await processEvent(row.id);
  } catch (err) { console.error(JSON.stringify({ level: "error", msg: "payment event deferred", event: e.id, error: String(err) })); }
  return Response.json({ received: true });
}
