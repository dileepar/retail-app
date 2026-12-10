import Link from "next/link";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Back, Badge, Field, Hidden, Money, Reveal, Section, Select, Table, Textarea, Timeline } from "@/components/ui";
import { db } from "@/db";
import { orderEvents, orderLines, orders, payments, refunds, returns, shipmentLines, shipments, users } from "@/db/schema";
import { formatDateTime } from "@/lib/core";
import { requireStaff } from "@/lib/session";
import { can } from "@/modules/permissions";
import { orderCancel, orderHold, orderPack, parcelDispatch, parcelUpdate, refundExtra, refundRequest, returnCreate } from "../../actions";
export const metadata = { title: "Order" };
export default async function StaffOrder({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireStaff("orders.view"), { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [o] = await db.select().from(orders).where(eq(orders.id, id));
  if (!o) notFound();
  const [lines, parcels, events, pays, refs, rets, reps] = await Promise.all([
    db.select().from(orderLines).where(eq(orderLines.orderId, id)).orderBy(orderLines.sku), db.select().from(shipments).where(eq(shipments.orderId, id)).orderBy(asc(shipments.createdAt)),
    db.select({ e: orderEvents, who: users.name }).from(orderEvents).leftJoin(users, eq(users.id, orderEvents.actorId)).where(eq(orderEvents.orderId, id)).orderBy(desc(orderEvents.createdAt)),
    db.select().from(payments).where(eq(payments.orderId, id)), db.select().from(refunds).where(eq(refunds.orderId, id)), db.select().from(returns).where(eq(returns.orderId, id)), db.select().from(orders).where(eq(orders.replacementOf, id)),
  ]);
  const sl = parcels.length ? await db.select().from(shipmentLines).where(inArray(shipmentLines.shipmentId, parcels.map((p) => p.id))) : [];
  const packed = (l: string) => sl.filter((x) => x.orderLineId === l && parcels.find((p) => p.id === x.shipmentId)!.status === "packed").reduce((a, x) => a + x.qty, 0);
  const left = (l: (typeof lines)[number]) => l.qty - l.qtyCancelled - l.qtyShipped - packed(l.id);
  const name = (l: string) => lines.find((x) => x.id === l)?.description, key = () => <input type="hidden" name="key" value={crypto.randomUUID()} readOnly />;
  const open = lines.filter((l) => left(l) > 0), refundable = lines.filter((l) => l.qtyRefunded < l.qty), returnable = lines.filter((l) => l.qtyShipped > l.qtyReturned), captured = pays.filter((p) => p.status === "captured");
  const Qty = ({ l, max, value, prefix = "qty" }: { l: (typeof lines)[number]; max: number; value: number; prefix?: string }) => <Field label={l.description} hint={`Up to ${max}`} name={`${prefix}:${l.id}`} type="number" min={0} max={max} defaultValue={value} />;
  return <>
    <Back href="/staff/orders">Orders</Back>
    <h1 className="mt-3">Order {o.number}</h1>
    <p className="mt-2 flex flex-wrap gap-2"><Badge s={o.status} /><Badge s={o.paymentStatus} /><Badge s={o.fulfilmentStatus} /></p>
    <p className="mt-2 text-dark">{formatDateTime(o.createdAt)}, {o.email}</p>
    {o.holdReason && <p className="mt-4 rounded-lg border-l-4 border-error bg-lightest p-3"><strong>On hold:</strong> {o.holdReason}</p>}
    {o.replacementOf && <p className="mt-2"><Link href={`/staff/orders/${o.replacementOf}`}>Original order</Link></p>}
    {reps.map((r) => <p key={r.id} className="mt-2"><Link href={`/staff/orders/${r.id}`}>Replacement order {r.number}</Link></p>)}
    <Section title="Items"><Table head={["SKU", "Item", "Ordered", "Packed", "Sent", "Cancelled", "Returned", "Refunded", "Total"]} rows={lines.map((l) => [l.sku, l.description, l.qty, packed(l.id), l.qtyShipped, l.qtyCancelled, l.qtyReturned, l.qtyRefunded, <Money key="m" v={l.total} />])} />
      <p className="mt-3">Items <Money v={o.subtotal} />, discount <Money v={o.discount} />{o.promotionLabel && ` (${o.promotionLabel})`}, delivery <Money v={o.shipping} />, tax <Money v={o.tax} />. <strong>Total <Money v={o.total} /></strong></p></Section>
    <Section title="Deliver to"><address className="not-italic">{o.address.name}, {o.address.line1}{o.address.line2 && `, ${o.address.line2}`}, {o.address.city} {o.address.region} {o.address.postcode}, {o.address.country}<br />{o.address.phone}<br />{o.deliveryName}</address></Section>
    <Section title="Parcels">
      <div className="space-y-4">{parcels.filter((p) => p.status !== "voided").map((p, i) => <div key={p.id} className="card"><h3 className="mb-2">Parcel {i + 1} <Badge s={p.status} /></h3>
        <ul className="mb-3">{sl.filter((x) => x.shipmentId === p.id).map((x) => <li key={x.orderLineId}>{x.qty} × {name(x.orderLineId)}</li>)}</ul>
        {p.carrier && <p>{p.carrier} {p.tracking}</p>}{p.note && <p className="text-dark">{p.note}</p>}
        {can(u.role, "orders.fulfil") && p.status === "packed" && <><ActionForm action={parcelDispatch} submit="Dispatch parcel" inline><Hidden id={p.id} /><Field label="Carrier" name="carrier" /><Field label="Tracking number" name="tracking" required={false} /></ActionForm><Reveal label="Unpack this parcel"><ActionForm action={parcelUpdate} submit="Unpack parcel" variant="btn-2"><Hidden id={p.id} status="voided" /><Field label="Reason" name="note" /></ActionForm></Reveal></>}
        {can(u.role, "orders.fulfil") && ["shipped", "exception", "lost"].includes(p.status) && <><ActionForm action={parcelUpdate} submit="Mark delivered" variant="btn-2"><Hidden id={p.id} status="delivered" /></ActionForm><Reveal label="Report a delivery problem"><ActionForm action={parcelUpdate} submit="Save problem" variant="btn-2"><Hidden id={p.id} /><Select label="Problem" name="status" options={[["exception", "Delayed or failed delivery"], ["lost", "Lost"]]} /><Textarea label="What happened and what’s next" name="note" /></ActionForm></Reveal></>}
      </div>)}</div>
      {can(u.role, "orders.fulfil") && o.status === "confirmed" && open.length > 0 && <div className="card mt-4"><h3 className="mb-3">Pack a parcel</h3><ActionForm key={open.map((l) => l.id + left(l)).join()} action={orderPack} submit="Pack parcel">{<Hidden id={id} />}{key()}{open.map((l) => <Qty key={l.id} l={l} max={left(l)} value={left(l)} />)}</ActionForm></div>}
    </Section>
    <Section title="Payments and refunds">
      <Table caption="Payments" empty="No payment needed" head={["Provider reference", "Status", "Amount"]} rows={pays.map((p) => [p.providerRef ?? "Not started", <Badge key="b" s={p.status} />, <Money key="m" v={p.amount} />])} />
      {refs.length > 0 && <div className="mt-4"><Table caption="Refunds" head={["Refund reason", "Status", "Amount"]} rows={refs.map((r) => [r.reason, <Badge key="b" s={r.status} />, <Money key="m" v={r.amount} />])} /></div>}
      {can(u.role, "refund.request") && captured.length > 0 && refundable.length > 0 && <Reveal label="Request a refund"><ActionForm action={refundRequest} submit="Request refund"><Hidden id={id} />{key()}<p>To refund items that haven’t been sent, cancel them instead.</p>{refundable.map((l) => <Qty key={l.id} l={l} max={l.qty - l.qtyRefunded} value={0} />)}<label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="shipping" value="1" className="size-5" />Refund delivery charge</label><Field label="Reason" name="reason" /></ActionForm></Reveal>}
      {can(u.role, "refund.request") && captured.length > 1 && <ActionForm action={refundExtra} submit="Refund duplicate payment" variant="btn-2"><Hidden id={id} /></ActionForm>}
    </Section>
    {rets.length > 0 && <Section title="Returns"><ul>{rets.map((r) => <li key={r.id}><Link href={`/staff/returns/${r.id}`}>Return: {r.reason}</Link> <Badge s={r.status} /></li>)}</ul></Section>}
    <Section title="Change this order">
      {can(u.role, "orders.hold") && o.status === "confirmed" && <Reveal label="Put on hold"><ActionForm action={orderHold} submit="Put on hold" variant="btn-2"><Hidden id={id} hold="true" /><Field label="Reason" name="reason" /></ActionForm></Reveal>}
      {can(u.role, "orders.hold") && o.status === "on_hold" && <Reveal label="Release hold"><ActionForm action={orderHold} submit="Release hold"><Hidden id={id} hold="false" /><Field label="What you checked" name="reason" /></ActionForm></Reveal>}
      {can(u.role, "orders.cancel") && open.length > 0 && !["cancelled", "completed"].includes(o.status) && <Reveal label="Cancel items"><ActionForm action={orderCancel} submit="Cancel items" confirm="Cancel these items? This can’t be undone. A refund will be requested if the order is paid."><Hidden id={id} />{open.map((l) => <Qty key={l.id} l={l} max={left(l)} value={o.status === "pending_payment" ? left(l) : 0} />)}<Field label="Reason" name="reason" /></ActionForm></Reveal>}
      {can(u.role, "returns.manage") && returnable.length > 0 && <Reveal label="Start a return for the customer"><ActionForm action={returnCreate} submit="Start return"><Hidden id={id} />{key()}{returnable.map((l) => <Qty key={l.id} l={l} max={l.qtyShipped - l.qtyReturned} value={0} />)}<Field label="Reason" name="reason" /><Textarea label="Notes" name="note" required={false} /></ActionForm></Reveal>}
    </Section>
    <Section title="History"><Timeline events={events.map(({ e, who }) => ({ id: e.id, message: e.message, when: formatDateTime(e.createdAt), who: who ?? undefined }))} /></Section>
  </>;
}
