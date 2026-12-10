import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { CheckoutForm } from "@/components/checkout-form";
import { AddressFields } from "@/components/ui";
import { db } from "@/db";
import { addresses } from "@/db/schema";
import { formatMoney } from "@/lib/core";
import { cartId, getSession } from "@/lib/session";
import { cartView } from "@/modules/cart";
import { calculate } from "@/modules/pricing";
export const metadata: Metadata = { title: "Checkout" };
export default async function Checkout() {
  const id = await cartId(), c = id ? await cartView(db, id) : null;
  if (!c?.items.length || c.items.some((i) => i.problem)) redirect("/cart");
  const s = await getSession();
  const [a] = s ? await db.select().from(addresses).where(eq(addresses.userId, s.user.id)).orderBy(desc(addresses.createdAt)).limit(1) : [];
  const methods = c.methods.map((m) => { const t = calculate(c.items, c.promos, m); return { id: m.id, name: m.name, description: m.description, price: t.shipping ? formatMoney(t.shipping) : "Free", total: formatMoney(t.total), totalMinor: t.total }; });
  const items = c.items.map((i) => ({ id: i.variantId, image: i.image, name: i.variant === "Standard" ? i.product : `${i.product}, ${i.variant}`, qty: i.qty, price: formatMoney(i.unitPrice * i.qty) }));
  const rows: [string, string][] = [["Items", formatMoney(c.totals.subtotal)], ...(c.totals.discount ? [[c.totals.promo!.name, `−${formatMoney(c.totals.discount)}`] as [string, string]] : []), ["Tax", formatMoney(c.totals.tax)]];
  return <div>
    <h1>Checkout</h1>
    {!s && <p className="mt-2">You’re checking out as a guest. <Link href="/login?next=/checkout">Sign in</Link> to use a saved address.</p>}
    <CheckoutForm items={items} methods={methods} orderKey={crypto.randomUUID()} rows={rows} signedIn={!!s} fields={<AddressFields a={a?.data} email={s?.user.email ?? ""} />} />
  </div>;
}
