import { desc, eq } from "drizzle-orm";
import { ActionForm } from "@/components/action-form";
import { Badge, Field, Hidden, Money, Reveal, Section, Table } from "@/components/ui";
import { db } from "@/db";
import { exportBatches, payoutLines, payouts, users } from "@/db/schema";
import { formatDate, formatDateTime } from "@/lib/core";
import { requireStaff } from "@/lib/session";
import { awaitingPayout } from "@/modules/finance";
import { exportAck, exportCreate, payoutImport, payoutResolve } from "../actions";
export const metadata = { title: "Finance" };
export default async function Finance() {
  await requireStaff("finance.manage");
  const [lines, waiting, exps] = await Promise.all([db.select({ l: payoutLines, p: payouts, who: users.name }).from(payoutLines).innerJoin(payouts, eq(payouts.id, payoutLines.payoutId)).leftJoin(users, eq(users.id, payoutLines.ownerId)).orderBy(desc(payouts.paidOn)).limit(500), awaitingPayout(), db.select({ id: exportBatches.id, rows: exportBatches.rows, at: exportBatches.createdAt, ack: exportBatches.acknowledgedAt }).from(exportBatches).orderBy(desc(exportBatches.createdAt)).limit(50)]);
  const ex = lines.filter((x) => x.l.status === "exception"), done = lines.filter((x) => x.l.status !== "exception");
  const net = new Map<string, number>(); for (const { l, p } of lines) net.set(p.reference, (net.get(p.reference) ?? 0) + (l.type === "charge" ? l.amount : l.type === "adjustment" ? 0 : -l.amount) - l.fee);
  return <><h1>Finance</h1>
    <Section title="Payout differences to resolve"><Table empty="Everything matches" head={["Payout", "Type", "Reference", "Amount", "Problem", "Resolution"]} rows={ex.map(({ l, p }) => [<>{p.reference}<span className="block text-dark">{formatDate(p.paidOn)}</span></>, l.type, <code key="c" className="break-all">{l.providerRef}</code>, <Money key="m" v={l.amount} />, l.issue, <ActionForm key="f" action={payoutResolve} submit="Resolve" variant="btn-2"><Hidden id={l.id} /><Field label="How it was resolved" name="resolution" /></ActionForm>])} /></Section>
    <Section title="Import a payout"><Reveal label="Choose a payout file"><ActionForm action={payoutImport} submit="Import payout"><p>CSV columns: type, reference, amount, fee. Type is charge, refund, dispute or adjustment. Amounts are always positive.</p><Field label="Payout reference" name="reference" /><Field label="Paid on" name="paidOn" type="date" /><Field label="CSV file" name="file" type="file" accept=".csv,text/csv" /></ActionForm></Reveal>
      {net.size > 0 && <Table caption="Payout totals" head={["Payout", "Net after refunds, disputes and fees"]} rows={[...net].map(([r, v]) => [r, <Money key="m" v={v} />])} />}</Section>
    <Section title="Not paid out yet"><Table empty="Nothing outstanding" head={["Order", "Type", "Reference", "Date", "Amount"]} rows={waiting.map((w) => [w.number, w.kind, <code key="c" className="break-all">{w.ref}</code>, formatDate(w.at), <Money key="m" v={Number(w.amount)} />])} /></Section>
    <Section title="Accounting export"><p className="mb-3">Each payment, refund and supplier invoice is exported once.</p><ActionForm action={exportCreate} submit="Export new entries" /><div className="mt-4"><Table empty="No exports yet" head={["Created", "Entries", "File", "Loaded into accounting"]} rows={exps.map((e) => [formatDateTime(e.at), e.rows, <a key="a" href={`/staff/finance/export/${e.id}`}>Download CSV</a>, e.ack ? formatDateTime(e.ack) : <ActionForm key="f" action={exportAck} submit="Mark as loaded" variant="btn-3"><Hidden id={e.id} /></ActionForm>])} /></div></Section>
    <Section title="Matched and resolved"><Table head={["Payout", "Type", "Amount", "Fee", "Status", "Resolution"]} rows={done.map(({ l, p, who }) => [p.reference, l.type, <Money key="m" v={l.amount} />, <Money key="f" v={l.fee} />, <Badge key="b" s={l.status} />, l.resolution ? `${l.resolution} (${who})` : ""])} /></Section></>;
}
