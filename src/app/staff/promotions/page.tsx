import { ActionForm } from "@/components/action-form";
import { Field, Hidden, Reveal, Select, Table } from "@/components/ui";
import { db } from "@/db";
import { categories, promotions } from "@/db/schema";
import { formatDateTime, formatMoney } from "@/lib/core";
import { requireStaff } from "@/lib/session";
import { savePromotion, togglePromotion } from "../actions";
export const metadata = { title: "Promotions" };
export default async function Promotions() {
  await requireStaff("price.edit");
  const [ps, cats] = await Promise.all([db.select().from(promotions).orderBy(promotions.startsAt), db.select().from(categories)]);
  return <><h1 className="mb-4">Promotions</h1><p>Only one promotion applies to an order: the one that saves the customer most.</p>
    <Reveal label="Create a promotion"><ActionForm action={savePromotion} submit="Create promotion"><Field label="Name" name="name" hint="Customers see this" /><Field label="Code" name="code" required={false} hint="Leave empty to apply it automatically" /><Select label="Type" name="type" options={[["percent", "Percent off"], ["fixed", "Amount off"]]} /><Field label="Discount" name="value" inputMode="decimal" className="w-32" /><Select label="Applies to" name="categoryId" options={[["", "Everything"], ...cats.map((c): [string, string] => [c.id, c.name])]} /><Field label="Minimum spend" name="min" required={false} className="w-32" /><Field label="Usage limit" name="limit" required={false} className="w-32" /><Field label="Starts" name="startsAt" type="datetime-local" required={false} /><Field label="Ends" name="endsAt" type="datetime-local" required={false} /></ActionForm></Reveal>
    <Table caption="Promotions" head={["Name", "Code", "Discount", "Runs", "Used", "Status"]} rows={ps.map((p) => [p.name, p.code ?? "Automatic", p.type === "percent" ? `${p.value}%` : formatMoney(p.value), `${formatDateTime(p.startsAt)} to ${p.endsAt ? formatDateTime(p.endsAt) : "no end"}`, `${p.usedCount}${p.usageLimit ? ` of ${p.usageLimit}` : ""}`, <ActionForm key="t" action={togglePromotion} submit={p.active ? "Turn off" : "Turn on"} variant="btn-3"><Hidden id={p.id} /></ActionForm>])} /></>;
}
