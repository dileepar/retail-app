import Link from "next/link";
import { formatPrice } from "@/lib/core";
import { AddButton } from "./add-button";
import { Arrow } from "./icons";
import { ProductImage } from "./product-image";
import { Scroller } from "./scroller";
export type GridItem = { slug: string; name: string; brand: string; image: string | null; category: string | null; categorySlug: string | null; variantId: string; minPrice: number; variants: number; available: number };
/** Photos have white backgrounds, so cards are white and the page behind them is tinted. */
export function ProductCard({ p, showCategory }: { p: GridItem; showCategory?: boolean }) {
  const out = p.available <= 0;
  return (
    <article className="group relative flex h-full flex-col rounded-2xl bg-white p-3 transition duration-200 hover:-translate-y-1 hover:shadow-lift sm:p-4">
      <div className={`aspect-square overflow-hidden transition-transform duration-300 group-hover:scale-105 ${out ? "opacity-45" : ""}`}><ProductImage src={p.image} loading="lazy" /></div>
      {showCategory && p.category && <p className="mt-2 text-sm leading-snug text-dark">{p.category}</p>}
      <h3 className={`leading-snug sm:text-[1.0625rem] ${showCategory ? "mt-0.5" : "mt-2"}`}><Link href={`/p/${p.slug}`} className="plain after:absolute after:inset-0 after:rounded-2xl group-hover:underline underline-offset-2"><span className="line-clamp-3">{p.name}</span></Link></h3>
      <div className="mt-auto flex min-h-15 items-end justify-between gap-2 pt-3">
        <p className="text-lg leading-tight font-bold tabular-nums sm:text-xl">{out ? <span className="text-base">Out of stock</span> : p.available <= 5 ? <span className="block text-sm text-warning">Only {p.available} left</span> : null}<span className={`block ${out ? "text-base font-normal text-dark" : ""}`}>{p.variants > 1 && <span className="text-sm font-normal">From </span>}{formatPrice(p.minPrice)}</span></p>
        {p.variants === 1 && !out && <AddButton variantId={p.variantId} name={p.name} />}
      </div>
    </article>
  );
}
export const ProductGrid = ({ items, cols = "sm:grid-cols-3 lg:grid-cols-4", showCategory }: { items: GridItem[]; cols?: string; showCategory?: boolean }) => (
  <ul className={`grid grid-cols-2 gap-3 md:gap-4 ${cols}`}>{items.map((p) => <li key={p.slug}><ProductCard p={p} showCategory={showCategory} /></li>)}</ul>
);
export const MoreLink = ({ href, children }: { href: string; children: string }) => <Link href={href} className="plain inline-flex min-h-12 items-center gap-2 font-bold underline-offset-4 hover:underline">{children}<Arrow className="size-5" /></Link>;
/** One row of products. */
export const Shelf = ({ title, href, more, items, showCategory }: { title: string; href?: string; more?: string; items: GridItem[]; showCategory?: boolean }) => items.length === 0 ? null : (
  <section className="mt-14"><Scroller title={<h2>{title}</h2>} label={title} action={href && more ? <MoreLink href={href}>{more}</MoreLink> : undefined}>{items.map((p) => <li key={p.slug} className="w-44 shrink-0 snap-start sm:w-56 lg:w-60"><ProductCard p={p} showCategory={showCategory} /></li>)}</Scroller></section>
);
