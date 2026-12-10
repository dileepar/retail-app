import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { ActionForm } from "@/components/action-form";
import { AddressFields, Badge, Hidden, Money, Reveal, Section, Sheet, Table } from "@/components/ui";
import { db } from "@/db";
import { addresses, orders } from "@/db/schema";
import { formatDate } from "@/lib/core";
import { requireCustomer } from "@/lib/session";
import { addAddress, logout, removeAddress, savePreferences } from "../actions";
export const metadata: Metadata = { title: "Account" };
export default async function Account() {
  const u = await requireCustomer("/account");
  const [os, as] = await Promise.all([db.select().from(orders).where(eq(orders.userId, u.id)).orderBy(desc(orders.createdAt)).limit(100), db.select().from(addresses).where(eq(addresses.userId, u.id))]);
  return <Sheet className="max-w-5xl">
    <h1>Account</h1><p className="text-dark">Signed in as {u.email}</p>
    <Section title="Orders"><Table empty="You haven’t ordered anything yet" head={["Order", "Placed", "Status", "Total"]} rows={os.map((o) => [<Link key="l" href={`/order/${o.number}`}>Order {o.number}</Link>, formatDate(o.createdAt), <Badge key="b" s={o.status} />, <Money key="m" v={o.total} />])} /></Section>
    <Section title="Addresses"><ul className="space-y-4">{as.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-6">{a.data.name}, {a.data.line1}, {a.data.city} {a.data.postcode}<ActionForm action={removeAddress} submit={`Remove ${a.data.line1}`} variant="btn-3"><Hidden id={a.id} /></ActionForm></li>)}</ul>
      <Reveal label="Add an address"><ActionForm action={addAddress} submit="Save address"><AddressFields a={{ name: u.name }} /></ActionForm></Reveal></Section>
    <Section title="Email preferences"><ActionForm action={savePreferences} submit="Save preferences" variant="btn-2"><label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="size-5" name="optin" value="1" defaultChecked={u.marketingOptIn} />Send news and offers</label></ActionForm></Section>
    <Section title="Sign out"><ActionForm action={logout} submit="Sign out" variant="btn-2" /></Section>
  </Sheet>;
}
