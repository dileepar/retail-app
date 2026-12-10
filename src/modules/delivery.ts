import { eq } from "drizzle-orm";
import { db } from "@/db";
import { deliveryMethods } from "@/db/schema";
import { config } from "@/lib/config";
import { formatPrice } from "@/lib/core";
/** Short delivery and returns facts, read from the live delivery methods so the shop never promises something it doesn't charge for. */
export async function deliveryFacts() {
  const methods = await db.select().from(deliveryMethods).where(eq(deliveryMethods.active, true)).orderBy(deliveryMethods.price);
  const free = methods.find((m) => m.freeOver !== null), fast = methods.length > 1 ? methods[methods.length - 1] : undefined;
  return {
    freeOver: free?.freeOver ?? null,
    facts: [
      ...(free ? [{ icon: "truck" as const, title: `Free delivery over ${formatPrice(free.freeOver!)}`, text: `${free.description.split(".")[0]}, or ${formatPrice(free.price)} on smaller orders` }] : []),
      ...(fast ? [{ icon: "bolt" as const, title: `${fast.name} ${formatPrice(fast.price)}`, text: fast.description }] : []),
      { icon: "back" as const, title: `${config.returnWindowDays} days to return`, text: "Start a return from your order page" },
    ],
  };
}
