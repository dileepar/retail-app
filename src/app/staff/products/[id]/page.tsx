import { and, eq, gt } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Back, Badge, Field, Hidden, Section, Select, Textarea } from "@/components/ui";
import { db } from "@/db";
import { categories, prices, products, taxCategories } from "@/db/schema";
import { formatDateTime, formatMoney, toInput } from "@/lib/core";
import { requireStaff } from "@/lib/session";
import { variantRows } from "@/modules/catalog";
import { can } from "@/modules/permissions";
import { addVariant, changePrice, changeStatus, saveProduct, toggleVariant } from "../../actions";
export const metadata = { title: "Product" };
export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireStaff("catalogue.edit"), { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [p] = await db.select().from(products).where(eq(products.id, id)); if (!p) notFound();
  const [vs, cats, taxes] = await Promise.all([variantRows(db, id), db.select().from(categories).orderBy(categories.name), db.select().from(taxCategories)]);
  const next = await Promise.all(vs.map((v) => db.select().from(prices).where(and(eq(prices.variantId, v.id), gt(prices.effectiveFrom, new Date()))).orderBy(prices.effectiveFrom).limit(1)));
  return <><Back href="/staff/products">Products</Back><h1 className="my-3">{p.name} <Badge s={p.status} /></h1>
    <div className="flex flex-wrap gap-4">{(["published", "draft", "archived"] as const).filter((s) => s !== p.status).map((s) => <ActionForm key={s} action={changeStatus} submit={{ published: "Publish product", draft: "Move to draft", archived: "Archive product" }[s]} variant={s === "published" ? "btn" : "btn-2"}><Hidden id={id} status={s} /></ActionForm>)}{p.status === "published" && <Link className="inline-flex min-h-11 items-center" href={`/p/${p.slug}`}>View in shop</Link>}</div>
    <Section title="Variants and prices"><div className="space-y-4">{vs.map((v, i) => <div key={v.id} className="card"><h3>{v.name} ({v.sku}){!v.active && " – off sale"}</h3><p className="mb-3">{v.price === null ? "No price yet" : formatMoney(v.price)}, {v.available} available{next[i][0] && `. Changes to ${formatMoney(next[i][0].amount)} on ${formatDateTime(next[i][0].effectiveFrom)}`}</p>
      {can(u.role, "price.edit") && <ActionForm action={changePrice} submit="Change price" variant="btn-2" inline><Hidden id={v.id} /><Field label="New price" name="amount" inputMode="decimal" defaultValue={v.price === null ? "" : toInput(v.price)} className="w-32" /><Field label="Start on" name="from" type="datetime-local" required={false} /></ActionForm>}
      <ActionForm action={toggleVariant} submit={v.active ? `Take ${v.name} off sale` : `Put ${v.name} on sale`} variant="btn-3"><Hidden id={v.id} active={String(!v.active)} /></ActionForm></div>)}
      <div className="card"><h3 className="mb-3">Add a variant</h3><ActionForm action={addVariant} submit="Add variant" variant="btn-2" inline><Hidden id={id} /><Field label="SKU" name="sku" /><Field label="Name" name="name" /></ActionForm></div></div></Section>
    <Section title="Details"><ActionForm action={saveProduct} submit="Save details" className="max-w-xl" key={p.image}><Hidden id={id} /><Field label="Name" name="name" defaultValue={p.name} /><Field label="Web address" name="slug" defaultValue={p.slug} /><Field label="Brand" name="brand" defaultValue={p.brand} required={false} /><Textarea label="Description" name="description" defaultValue={p.description} required={false} /><Select label="Category" name="categoryId" defaultValue={p.categoryId ?? ""} options={[["", "None"], ...cats.map((c): [string, string] => [c.id, c.name])]} /><Select label="Tax" name="taxCategoryId" defaultValue={p.taxCategoryId} options={taxes.map((t) => [t.id, `${t.name} (${t.rateBps / 100}%)`])} /><Field label="Photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required={false} hint="JPG, PNG or WebP, up to 5 MB" /></ActionForm></Section></>;
}
