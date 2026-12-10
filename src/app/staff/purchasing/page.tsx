import Link from "next/link";
import { sql } from "drizzle-orm";
import { ActionForm } from "@/components/action-form";
import { Badge, Field, Money, Reveal, Section, Select, Table } from "@/components/ui";
import { db } from "@/db";
import { suppliers } from "@/db/schema";
import { formatDate } from "@/lib/core";
import { requireStaff } from "@/lib/session";
import { can } from "@/modules/permissions";
import { addSupplier, newPo } from "../actions";
export const metadata = { title: "Purchasing" };
export default async function Purchasing() {
  const u = await requireStaff(), ss = await db.select().from(suppliers).orderBy(suppliers.name);
  const rows = await db.execute<Record<string, string>>(sql`select p.id, p.number, p.status, p.expected_on, s.name supplier, coalesce(sum(l.qty*l.unit_cost),0) total from purchase_orders p join suppliers s on s.id=p.supplier_id left join po_lines l on l.po_id=p.id group by p.id, s.name order by p.created_at desc limit 200`);
  return <><h1 className="mb-4">Purchasing</h1>
    {can(u.role, "purchasing.edit") && <><Reveal label="Create a purchase order"><ActionForm action={newPo} submit="Create purchase order"><Select label="Supplier" name="supplierId" options={ss.map((s) => [s.id, s.name])} /><Field label="Expected delivery" name="expectedOn" type="date" required={false} /></ActionForm></Reveal><Reveal label="Add a supplier"><ActionForm action={addSupplier} submit="Add supplier"><Field label="Name" name="name" /><Field label="Email" name="email" type="email" required={false} /><Field label="Payment terms" name="terms" required={false} /></ActionForm></Reveal></>}
    <Table caption="Purchase orders" empty="No purchase orders yet" head={["Purchase order", "Supplier", "Expected", "Status", "Value"]} rows={rows.map((p) => [<Link key="l" href={`/staff/purchasing/${p.id}`}>{p.number}</Link>, p.supplier, p.expected_on ? formatDate(p.expected_on) : "Not set", <Badge key="b" s={p.status} />, <Money key="m" v={Number(p.total)} />])} />
    <Section title="Suppliers"><Table head={["Supplier", "Email", "Terms"]} rows={ss.map((s) => [s.name, s.email, s.terms])} /></Section></>;
}
