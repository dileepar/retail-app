import Link from "next/link";
import { sql } from "drizzle-orm";
import { ActionForm } from "@/components/action-form";
import { Badge, Field, Reveal, Table } from "@/components/ui";
import { db } from "@/db";
import { requireStaff } from "@/lib/session";
import { addCategory, createProduct } from "../actions";
export const metadata = { title: "Products" };
export default async function Products() {
  await requireStaff("catalogue.edit");
  const rows = await db.execute<Record<string, string>>(sql`select p.id, p.name, p.status, c.name category, (select count(*) from variants v where v.product_id = p.id) n from products p left join categories c on c.id = p.category_id order by p.name`);
  return <><h1 className="mb-4">Products</h1><p><Link href="/staff/products/import">Import from a CSV file</Link></p>
    <Reveal label="Add a product"><ActionForm action={createProduct} submit="Create product"><Field label="Name" name="name" /></ActionForm></Reveal>
    <Reveal label="Add a category"><ActionForm action={addCategory} submit="Add category"><Field label="Name" name="name" /></ActionForm></Reveal>
    <Table caption="Products" head={["Product", "Category", "Variants", "Status"]} rows={rows.map((p) => [<Link key="l" href={`/staff/products/${p.id}`}>{p.name}</Link>, p.category ?? "None", p.n, <Badge key="b" s={p.status} />])} /></>;
}
