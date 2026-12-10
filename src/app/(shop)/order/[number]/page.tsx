import type { Metadata } from "next";
import { and, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Field, Hidden, Money, Reveal, Section, Select, Sheet, Table, Textarea, Timeline } from "@/components/ui";
import { db } from "@/db";
import { orderEvents, orderLines, payments, shipments } from "@/db/schema";
import { formatDateTime, formatMoney } from "@/lib/core";
import { findOrderFor } from "@/lib/session";
import { askReturn, cancelOrder, payNow } from "../../actions";
export const metadata: Metadata = { title: "Order", referrer: "no-referrer" };
export default async function OrderPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ t?: string }> }) {
  const { t = "" } = await searchParams, o = await findOrderFor((await params).number, t);
  if (!o) notFound();
  const [lines, events, parcels, pays] = await Promise.all([
    db.select().from(orderLines).where(eq(orderLines.orderId, o.id)), db.select().from(orderEvents).where(and(eq(orderEvents.orderId, o.id), eq(orderEvents.public, true))).orderBy(desc(orderEvents.createdAt)),
    db.select().from(shipments).where(eq(shipments.orderId, o.id)), db.select().from(payments).where(eq(payments.orderId, o.id)).orderBy(desc(payments.createdAt)),
  ]);
  const waiting = o.status === "pending_payment", late = !!o.reservedUntil && o.reservedUntil < new Date(), declined = pays[0]?.status === "failed";
  const headline = waiting ? (late ? "Time to pay has run out" : declined ? "Payment was declined" : "Waiting for payment") : o.status === "on_hold" ? "We’re checking your order" : o.status === "cancelled" ? "Order cancelled" : o.status === "completed" ? "Order complete" : o.fulfilmentStatus === "fulfilled" ? "On its way" : o.fulfilmentStatus === "partial" ? "Part of your order is on its way" : "Order confirmed";
  const returnable = lines.filter((l) => l.qtyShipped > l.qtyReturned), auth = { number: o.number, t };
  const canCancel = (o.status === "confirmed" || waiting) && o.fulfilmentStatus === "unfulfilled" && !parcels.some((p) => p.status === "packed");
  return <Sheet className="max-w-5xl">
    <h1>{headline}</h1>
    <p className="mt-2 text-dark">Order {o.number}, placed {formatDateTime(o.createdAt)}</p>
    {waiting && !late && <div className="card mt-6 stack max-w-xl">
      <p>{declined ? "Your card was not charged. You can try again." : "If you’ve just paid, this can take a minute to confirm. Don’t pay twice: reload this page to check."} We’re holding your items until {formatDateTime(o.reservedUntil!)}.</p>
      <ActionForm action={payNow} submit={declined ? "Try payment again" : "Go to payment"}><Hidden {...auth} /></ActionForm>
    </div>}
    <Section title="Items">
      <Table head={["Item", "Quantity", "Sent", "Price with tax"]} rows={lines.map((l) => [<span key="d">{l.description}{l.qtyCancelled > 0 && <span className="block text-dark">{l.qtyCancelled} cancelled</span>}</span>, l.qty, l.qtyShipped, <Money key="m" v={l.total} />])} />
      <dl className="ml-auto mt-4 grid max-w-xs grid-cols-2 gap-y-1">{o.discount > 0 && <><dt>{o.promotionLabel}</dt><dd className="text-right">−{formatMoney(o.discount)}</dd></>}<dt>Delivery</dt><dd className="text-right"><Money v={o.shipping} /></dd><dt>Tax included</dt><dd className="text-right"><Money v={o.tax} /></dd><dt className="font-bold">Total</dt><dd className="text-right font-bold"><Money v={o.total} /></dd></dl>
    </Section>
    {parcels.some((p) => p.shippedAt) && <Section title="Parcels"><Table head={["Carrier", "Tracking", "Status"]} rows={parcels.filter((p) => p.shippedAt).map((p) => [p.carrier, p.tracking || "Not available", p.status === "exception" ? "Delivery problem" : p.status])} /></Section>}
    <Section title="Delivery address"><address className="not-italic">{o.address.name}<br />{o.address.line1}{o.address.line2 && `, ${o.address.line2}`}<br />{o.address.city} {o.address.region} {o.address.postcode}</address></Section>
    <Section title="Progress"><Timeline events={events.map((e) => ({ id: e.id, message: e.message, when: formatDateTime(e.createdAt) }))} /></Section>
    {returnable.length > 0 && <Section title="Return items"><p className="mb-2">You have {o.policy.returnDays} days to ask for a return.</p><Reveal label="Start a return">
      <ActionForm action={askReturn} submit="Request return"><Hidden {...auth} /><input type="hidden" name="key" value={crypto.randomUUID()} readOnly />
        {returnable.map((l) => <Field key={l.id} label={l.description} hint={`Up to ${l.qtyShipped - l.qtyReturned}`} name={`qty:${l.id}`} type="number" min={0} max={l.qtyShipped - l.qtyReturned} defaultValue={0} />)}
        <Select label="Reason" name="reason" options={["Changed my mind", "Arrived damaged", "Wrong item", "Not as described"].map((x) => [x, x])} />
        <Textarea label="Details" name="note" required={false} /><Field label="Photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required={false} hint="JPG, PNG or WebP, up to 5 MB" />
      </ActionForm></Reveal></Section>}
    {canCancel && <Section title="Cancel this order"><ActionForm action={cancelOrder} submit="Cancel order" variant="btn-3" confirm="Cancel this whole order? This can’t be undone. Any payment is refunded after a quick check."><Hidden {...auth} /></ActionForm></Section>}
  </Sheet>;
}
