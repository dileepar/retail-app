import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Back, Badge, Hidden, Section, Select, Table } from "@/components/ui";
import { db } from "@/db";
import { attachments, orderLines, orders, returnLines, returns } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { can } from "@/modules/permissions";
import { returnInspect, returnRefund, returnReplace, returnStep } from "../../actions";
export const metadata = { title: "Return" };
export default async function Return({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireStaff("returns.manage"), { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [x] = await db.select().from(returns).innerJoin(orders, eq(orders.id, returns.orderId)).where(eq(returns.id, id)); if (!x) notFound();
  const r = x.returns, [lines, files] = await Promise.all([db.select().from(returnLines).innerJoin(orderLines, eq(orderLines.id, returnLines.orderLineId)).where(eq(returnLines.returnId, id)), db.select().from(attachments).where(eq(attachments.returnId, id))]);
  const step = (s: string, l: string, v: "btn" | "btn-2" = "btn") => <ActionForm action={returnStep} submit={l} variant={v}><Hidden id={id} step={s} /></ActionForm>;
  return <><Back href="/staff/returns">Returns</Back><h1 className="my-3">Return for order {x.orders.number} <Badge s={r.status} /></h1><p><Link href={`/staff/orders/${r.orderId}`}>View order {x.orders.number}</Link></p><p className="mt-3"><strong>{r.reason}.</strong> {r.note}</p>
    {files.map((f, i) => <p key={f.id}><a href={`/files/${f.id}`} target="_blank">Customer photo {i + 1} (opens in a new tab)</a></p>)}
    <Section title="Items"><Table head={["Item", "Quantity", "Decision"]} rows={lines.map(({ return_lines: l, order_lines: o }) => [o.description, l.qty, l.disposition?.replace("_", " ") ?? "Not inspected"])} /></Section>
    <Section title="Next step">
      {r.status === "requested" && <div className="flex gap-4">{step("authorized", "Approve return")}{step("rejected", "Decline return", "btn-2")}</div>}
      {r.status === "authorized" && <div className="flex gap-4">{step("received", "Mark as received")}{step("rejected", "Close, never arrived", "btn-2")}</div>}
      {r.status === "received" && <ActionForm action={returnInspect} submit="Save inspection" className="max-w-md"><Hidden id={id} />{lines.map(({ return_lines: l, order_lines: o }) => <Select key={l.id} label={`${l.qty} × ${o.description}`} name={`d:${l.id}`} options={[["quarantine", "Damaged: quarantine"], ["restock", "Like new: back on sale"], ["write_off", "Unusable: write off"]]} />)}</ActionForm>}
      {r.status === "inspected" && <div className="flex flex-wrap items-start gap-6">{can(u.role, "refund.request") && <ActionForm action={returnRefund} submit="Request refund"><Hidden id={id} /><label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="shipping" value="1" className="size-5" />Refund delivery charge</label></ActionForm>}<ActionForm action={returnReplace} submit="Send replacement" variant="btn-2"><Hidden id={id} /></ActionForm></div>}
      {r.status === "closed" && (r.replacementOrderId ? <Link href={`/staff/orders/${r.replacementOrderId}`}>View replacement order</Link> : <p>Closed. See the order for refund progress.</p>)}{r.status === "rejected" && <p>This return was declined.</p>}
    </Section></>;
}
