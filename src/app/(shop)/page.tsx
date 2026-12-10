import Link from "next/link";
import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import { CategoryTile } from "@/components/category-tiles";
import { Facts } from "@/components/facts";
import { Arrow } from "@/components/icons";
import { MoreLink, ProductGrid, Shelf } from "@/components/product-grid";
import { ProductImage } from "@/components/product-image";
import { Scroller } from "@/components/scroller";
import { Tabs } from "@/components/tabs";
import { db } from "@/db";
import { promotions } from "@/db/schema";
import { formatPrice } from "@/lib/core";
import { listStorefront, shopBrands, shopCategories } from "@/modules/catalog";
import { deliveryFacts } from "@/modules/delivery";

const POPULAR = ["laptops", "graphics-cards", "monitors", "keyboards-and-mice", "headsets-and-speakers", "console-gaming", "processors", "gaming-chairs"];
/** In the order you would choose them. */
const BUILD = ["processors", "motherboards", "memory", "graphics-cards", "internal-storage", "cooling", "power-supplies-and-ups", "pc-cases"];
const CHEAP = 10000;
const inStock = (f: Parameters<typeof listStorefront>[0] = {}) => listStorefront({ ...f, inStock: true }).then((r) => r.items);
export default async function Home() {
  const now = new Date();
  const [fresh, cheap, top, laptops, consoles, cats, brands, delivery, [offer]] = await Promise.all([
    inStock(), inStock({ max: CHEAP }), inStock({ sort: "price-desc" }), inStock({ category: "laptops", sort: "price" }), inStock({ category: "console-gaming" }), shopCategories(), shopBrands(), deliveryFacts(),
    // Automatic offers only: codes are for the customers they were given to.
    db.select().from(promotions).where(and(eq(promotions.active, true), isNull(promotions.code), lte(promotions.startsAt, now), or(isNull(promotions.endsAt), gt(promotions.endsAt, now)))).limit(1),
  ]);
  const pick = (list: string[]) => list.flatMap((x) => cats.filter((c) => c.slug === x));
  const under = `Under ${formatPrice(CHEAP)}`, build = pick(BUILD);
  return <>
    <div className="grid gap-3 md:gap-4 lg:grid-cols-[1fr_21rem]">
      <section className="relative isolate grid items-center overflow-hidden rounded-3xl bg-brand sm:grid-cols-[1fr_1.1fr]">
        <div aria-hidden="true" className="absolute -right-24 -bottom-40 -z-10 size-[36rem] rounded-full border-[5rem] border-white/25" />
        <div className="relative z-10 p-6 pt-8 sm:py-14 sm:pr-0 sm:pl-12">
          <h1 className="display text-[2.75rem] leading-[.95] text-ink sm:text-5xl xl:text-[4rem]">Upgrade your setup</h1>
          <p className="mt-4 max-w-xs text-lg leading-snug text-ink">Laptops, PC parts and gaming gear from {brands.length} brands.</p>
          <div className="mt-7 flex flex-wrap gap-2 max-sm:[&>a]:px-5 sm:gap-3"><Link className="btn btn-ink" href="/shop?category=laptops">Shop laptops</Link><Link className="btn-2" href="/shop">See everything</Link></div>
        </div>
        <div aria-hidden="true" className="relative mx-auto aspect-[5/4] w-full max-w-md sm:max-w-none [&_img]:absolute [&_img]:drop-shadow-[0_16px_16px_rgb(0_0_0/.35)]">
          <img src="/products/cutouts/AUD-010.webp" alt="" className="top-[4%] right-[7%] w-[34%] rotate-6" />
          <img src="/products/cutouts/LAP-002.webp" alt="" className="top-[19%] left-[1%] w-[79%]" />
          <img src="/products/cutouts/KBM-007.webp" alt="" className="right-[7%] bottom-[7%] w-[20%] -rotate-12" />
        </div>
      </section>
      <div className="grid gap-3 sm:grid-cols-2 md:gap-4 lg:grid-cols-1">
        {offer && <Link href="/shop" className="plain on-ink group flex flex-col justify-between rounded-3xl bg-ink p-7 text-white">
          <span><span className="display block text-5xl leading-none text-brand">{offer.type === "percent" ? `${offer.value}%` : formatPrice(offer.value)} off</span><span className="mt-3 block text-lg leading-snug">{offer.minSubtotal > 0 ? `When you spend ${formatPrice(offer.minSubtotal)} or more` : "On your order"}{offer.categoryId ? " on selected items" : ""}. No code needed.</span>{offer.endsAt && <span className="mt-2 block">Ends {offer.endsAt.toLocaleDateString()}</span>}</span>
          <span className="mt-6 inline-flex items-center gap-2 font-bold group-hover:underline underline-offset-4">Start shopping <Arrow className="size-5" /></span>
        </Link>}
        <Link href="/shop?category=keyboards-and-mice" className="plain group relative flex min-h-52 flex-col justify-between overflow-hidden rounded-3xl bg-brand-soft p-7">
          <span className="display text-2xl leading-tight">Keyboards and mice</span>
          <img src="/products/cutouts/KBM-011.webp" alt="" className="absolute -right-8 -bottom-5 w-[78%] -rotate-6 drop-shadow-[0_12px_12px_rgb(0_0_0/.25)] transition-transform duration-300 group-hover:-translate-y-1" />
          <span className="relative grid size-12 place-items-center rounded-full bg-ink text-white"><Arrow className="size-5" /></span>
        </Link>
      </div>
    </div>
    <div className="mt-3 md:mt-4"><Facts facts={delivery.facts} row /></div>

    <section className="mt-14"><Scroller title={<h2>Shop by department</h2>} label="Departments" fits action={<MoreLink href="/categories">All departments</MoreLink>}>{pick(POPULAR).map((c) => <li key={c.slug} className="w-32 shrink-0 snap-start sm:w-40 xl:w-auto xl:flex-1"><CategoryTile c={c} /></li>)}</Scroller></section>

    <section className="mt-14"><Tabs label="Featured products" title={<h2>Find something new</h2>} tabs={[{ name: "New in", panel: <ProductGrid items={fresh.slice(0, 8)} showCategory /> }, { name: under, panel: <ProductGrid items={cheap.slice(0, 8)} showCategory /> }, { name: "Premium", panel: <ProductGrid items={top.slice(0, 8)} showCategory /> }]} /></section>

    {build.length > 0 && <section className="on-ink mt-14 grid gap-8 rounded-3xl bg-ink p-6 text-white sm:p-10 lg:grid-cols-[17rem_1fr] lg:gap-12">
      <div><h2 className="display text-4xl leading-none sm:text-5xl">Build your own PC</h2><p className="mt-4 text-lg leading-snug text-white/85">Start with the processor, then choose each part in order.</p><Link href={`/shop?category=${build[0].slug}`} className="btn mt-6">Choose a processor</Link></div>
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">{build.map((c, i) => <li key={c.slug}><Link href={`/shop?category=${c.slug}`} className="plain group relative flex h-full flex-col rounded-2xl bg-white p-3 text-ink transition duration-200 hover:-translate-y-1"><span className="absolute top-3 left-3 z-10 grid size-7 place-items-center rounded-full bg-brand text-sm font-bold">{i + 1}</span><span className="mx-auto block aspect-square w-full max-w-28 overflow-hidden"><ProductImage src={c.image} loading="lazy" /></span><span className="mt-2 text-center leading-tight font-bold">{c.name}</span></Link></li>)}</ol>
    </section>}

    <Shelf title="Laptops" href="/shop?category=laptops" more="All laptops" items={laptops} />
    <Shelf title="Console gaming" href="/shop?category=console-gaming" more="All console gaming" items={consoles} />

    <section className="mt-14"><h2 className="mb-5">Shop by brand</h2><ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">{brands.slice(0, 12).map((b) => <li key={b}><Link href={`/shop?brand=${encodeURIComponent(b)}`} className="plain display flex min-h-20 items-center justify-center rounded-2xl bg-white px-2 text-lg transition duration-200 hover:-translate-y-1 hover:shadow-lift sm:text-xl">{b}</Link></li>)}</ul></section>
  </>;
}
