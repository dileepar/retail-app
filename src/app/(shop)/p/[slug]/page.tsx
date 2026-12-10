import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { BuyForm } from "@/components/buy-form";
import { Facts } from "@/components/facts";
import { Shelf } from "@/components/product-grid";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ProductImage } from "@/components/product-image";
import { formatPrice } from "@/lib/core";
import { getProduct, listStorefront } from "@/modules/catalog";
import { deliveryFacts } from "@/modules/delivery";
const load = cache(getProduct);
type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const p = await load((await params).slug); return { title: p?.name, description: p?.description.slice(0, 155) }; }
export default async function Product({ params }: P) {
  const p = await load((await params).slug);
  if (!p) notFound();
  const first = p.variants.find((v) => v.available > 0);
  const [cat] = p.categoryId ? await db.select().from(categories).where(eq(categories.id, p.categoryId)) : [];
  const related = cat ? (await listStorefront({ category: cat.slug, inStock: true })).items.filter((x) => x.slug !== p.slug) : [];
  const { facts } = await deliveryFacts();
  return <>
    <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-x-2 text-sm">{[["/", "Home"], ...(cat ? [[`/shop?category=${cat.slug}`, cat.name]] : [])].map(([href, name]) => <span key={href}><Link className="plain inline-flex min-h-9 items-center underline-offset-4 hover:underline" href={href}>{name}</Link> <span aria-hidden="true">›</span></span>)}<span aria-current="page" className="text-dark">{p.name}</span></nav>
    <div className="grid items-start gap-4 lg:grid-cols-[1.15fr_1fr]">
      <div className="rounded-3xl bg-white p-4 sm:p-10"><div className="mx-auto aspect-square w-full max-w-72 overflow-hidden sm:max-w-xl"><ProductImage src={p.image} alt={p.name} /></div></div>
      <div className="rounded-3xl bg-white p-6 sm:p-10 lg:sticky lg:top-24">
        <h1 className="text-2xl sm:text-3xl">{p.name}</h1>
        <p className="mt-3 max-w-prose">{p.description}</p>
        <div className="mt-6">{first ? <BuyForm name={p.name} variants={p.variants.map((v) => ({ id: v.id, name: v.name, price: formatPrice(v.price!), available: v.available }))} /> : <><p className="display text-4xl sm:text-5xl">{formatPrice(Math.min(...p.variants.map((v) => v.price!)))}</p><p className="mt-3 font-bold">Out of stock</p>{cat && <Link className="btn-2 mt-4" href={`/shop?category=${cat.slug}&stock=1`}>See what’s in stock</Link>}</>}</div>
        <div className="mt-8 border-t border-light pt-6"><Facts facts={facts} /></div>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-1 border-t border-light pt-5 text-sm">{p.brand && <div className="flex gap-2"><dt className="text-dark">Brand</dt><dd><Link href={`/shop?brand=${encodeURIComponent(p.brand)}`}>{p.brand}</Link></dd></div>}<div className="flex gap-2"><dt className="text-dark">Product code</dt><dd>{p.variants.map((v) => v.sku).join(", ")}</dd></div></dl>
      </div>
    </div>
    <Shelf title={cat ? `More ${cat.name.toLowerCase().replace(/\bpc\b/, "PC").replace(/\bups\b/, "UPS")}` : "More products"} href={cat ? `/shop?category=${cat.slug}` : undefined} more="See all" items={related} />
  </>;
}
