import type { Metadata } from "next";
import Link from "next/link";
import { Check, Close, Filter, Left, Search } from "@/components/icons";
import { ProductGrid, Shelf } from "@/components/product-grid";
import { SortSelect } from "@/components/sort-select";
import { Pager } from "@/components/ui";
import { formatPrice } from "@/lib/core";
import { listStorefront, shopBrands, shopCategories } from "@/modules/catalog";
export const metadata: Metadata = { title: "Products" };
const BANDS: [number, number | null][] = [[0, 5000], [5000, 20000], [20000, 50000], [50000, 100000], [100000, null]];
const bandKey = ([a, b]: [number, number | null]) => `${a}-${b ?? ""}`;
const bandName = ([a, b]: [number, number | null]) => b === null ? `${formatPrice(a)} and over` : a === 0 ? `Under ${formatPrice(b)}` : `${formatPrice(a)} to ${formatPrice(b)}`;
const SORTS = [["", "Newest"], ["price", "Lowest price"], ["price-desc", "Highest price"], ["name", "Name"]];

type Choice = { label: string; href: string; on: boolean };
const Choices = ({ items }: { items: Choice[] }) => <ul>{items.map((c) => <li key={c.label}><Link href={c.href} scroll={false} aria-current={c.on || undefined} className={`plain flex min-h-10 items-center gap-3 leading-tight hover:underline underline-offset-4 ${c.on ? "font-bold" : ""}`}><span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded border ${c.on ? "border-ink bg-ink text-white" : "border-medium bg-white"}`}>{c.on && <Check className="size-4" />}</span>{c.label}</Link></li>)}</ul>;
const Group = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="border-t border-light pt-4 first:border-0 first:pt-0"><h2 className="mb-1 text-base sm:text-base">{title}</h2>{children}</div>;

export default async function Shop({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const raw = await searchParams, get = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string).slice(0, 80) : "");
  const f = { q: get("q"), category: get("category"), brand: get("brand"), price: get("price"), stock: get("stock"), sort: get("sort") };
  const band = BANDS.find((b) => bandKey(b) === f.price);
  const to = (x: Partial<typeof f> & { page?: string }) => { const p = new URLSearchParams(Object.entries({ ...f, ...x }).filter(([, v]) => v) as [string, string][]).toString(); return p ? `/shop?${p}` : "/shop"; };
  const [cats, r, brands] = await Promise.all([shopCategories(), listStorefront({ category: f.category, brand: f.brand, q: f.q, sort: f.sort, inStock: f.stock === "1", min: band?.[0], max: band?.[1] ?? undefined, page: parseInt(get("page")) }), shopBrands(f.category)]);
  const cat = cats.find((c) => c.slug === f.category), title = f.q ? `Results for “${f.q}”` : cat?.name ?? (f.brand || "All products");
  const chips = [f.q && cat && { label: cat.name, href: to({ category: "" }) }, f.brand && { label: f.brand, href: to({ brand: "" }) }, band && { label: bandName(band), href: to({ price: "" }) }, f.stock === "1" && { label: "In stock", href: to({ stock: "" }) }].filter((x) => !!x);
  const brandChoices = brands.map((b) => ({ label: b, href: to({ brand: f.brand === b ? "" : b }), on: f.brand === b }));
  const first = brandChoices.slice(0, 8), rest = brandChoices.slice(8);
  const suggestions = r.items.length ? [] : (await listStorefront({ inStock: true })).items;
  const bare = r.items.length === 0; // nothing to filter
  const filters = <div className="space-y-5">
    <Group title="Price"><Choices items={BANDS.map((b) => ({ label: bandName(b), href: to({ price: band === b ? "" : bandKey(b) }), on: band === b }))} /></Group>
    <Group title="Availability"><Choices items={[{ label: "In stock only", href: to({ stock: f.stock === "1" ? "" : "1" }), on: f.stock === "1" }]} /></Group>
    {brandChoices.length > 1 && <Group title="Brand"><Choices items={first} />{rest.length > 0 && <details open={rest.some((x) => x.on)}><summary className="cursor-pointer py-2 text-primary underline underline-offset-2">{rest.length} more brands</summary><Choices items={rest} /></details>}</Group>}
    {!cat && <Group title="Department"><ul>{cats.map((c) => <li key={c.slug}><Link href={to({ category: c.slug, brand: "" })} className="plain flex min-h-10 items-center justify-between gap-3 leading-tight underline-offset-4 hover:underline">{c.name}{!f.q && <span className="text-sm text-dark">{c.n}<span className="sr-only"> products</span></span>}</Link></li>)}</ul></Group>}
  </div>;
  return <>
    {cat && <Link href="/categories" className="plain mb-1 inline-flex min-h-11 items-center gap-1 underline-offset-4 hover:underline"><Left className="size-5" />All departments</Link>}
    <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <h1 className="flex flex-wrap items-baseline gap-x-4">{title}<span className="text-base font-normal tracking-normal text-dark [font-stretch:100%]">{r.total} {r.total === 1 ? "product" : "products"}</span></h1>
      {r.total > 1 && <SortSelect value={SORTS.some(([v]) => v === f.sort) ? f.sort : ""} urls={SORTS.map(([value, label]) => ({ value, label, href: to({ sort: value }) }))} />}
    </div>
    <div className={bare ? "" : "grid gap-x-8 gap-y-4 lg:grid-cols-[15rem_1fr]"}>
      {!bare && <><aside aria-label="Filters" className="hidden self-start rounded-3xl bg-white p-6 lg:block">{filters}</aside>
      <details className="rounded-2xl bg-white lg:hidden"><summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-5 font-bold [&::-webkit-details-marker]:hidden"><Filter className="size-5" />Filter products{chips.length > 0 && ` (${chips.length} on)`}</summary><div className="px-5 pt-2 pb-5">{filters}</div></details></>}
      <div className="min-w-0">
        {chips.length > 0 && <ul aria-label="Filters in use" className="mb-4 flex flex-wrap gap-2">{chips.map((c) => <li key={c.label}><Link href={c.href} scroll={false} className="plain inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-white hover:bg-darkest"><span className="sr-only">Remove filter: </span>{c.label}<Close className="size-4" /></Link></li>)}</ul>}
        {r.items.length ? <ProductGrid items={r.items} cols="sm:grid-cols-3 xl:grid-cols-4" showCategory={!cat} /> : <div className="rounded-3xl bg-white px-6 py-14 text-center"><span className="mx-auto grid size-20 place-items-center rounded-full bg-brand"><Search className="size-9" /></span><p className="mt-5 text-xl font-bold">No products match</p><p className="mx-auto mt-1 max-w-sm text-dark">{chips.length ? "Remove a filter above, or look through all products." : "Check the spelling or try fewer words."}</p><Link href="/shop" className="btn mt-6">See all products</Link></div>}
        <Pager page={r.page} pages={r.pages} href={(p) => to({ page: String(p) })} />
      </div>
    </div>
    <Shelf title="You might like" items={suggestions} showCategory />
  </>;
}
