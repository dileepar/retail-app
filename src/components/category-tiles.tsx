import Link from "next/link";
import { ProductImage } from "./product-image";
export type Category = { slug: string; name: string; image: string | null; n: string };
export const CategoryTile = ({ c, count }: { c: Category; count?: boolean }) => (
  <Link href={`/shop?category=${c.slug}`} className="plain group flex h-full flex-col rounded-2xl bg-white p-3 text-center transition duration-200 hover:-translate-y-1 hover:shadow-lift">
    <span className="mx-auto block aspect-square w-full max-w-36 overflow-hidden transition-transform duration-300 group-hover:scale-105"><ProductImage src={c.image} loading="lazy" /></span>
    <span className="mt-2 block leading-tight font-bold">{c.name}</span>{count && <span className="text-sm text-dark">{c.n} products</span>}
  </Link>
);
export const CategoryTiles = ({ cats }: { cats: Category[] }) => <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-5">{cats.map((c) => <li key={c.slug}><CategoryTile c={c} count /></li>)}</ul>;
