import Link from "next/link";
import { Departments } from "@/components/departments";
import { Cart, Search, Truck, User } from "@/components/icons";
import { db } from "@/db";
import { contentPages } from "@/db/schema";
import { config } from "@/lib/config";
import { formatPrice } from "@/lib/core";
import { cartId, getSession } from "@/lib/session";
import { cartView } from "@/modules/cart";
import { shopCategories } from "@/modules/catalog";
import { deliveryFacts } from "@/modules/delivery";

const POPULAR = ["laptops", "graphics-cards", "monitors", "keyboards-and-mice", "headsets-and-speakers", "console-gaming"];
const WRAP = "mx-auto w-full max-w-7xl px-4";
const Logo = () => <Link href="/" className="display inline-flex min-h-12 items-center text-[1.6rem] lowercase sm:text-3xl">{config.storeName.split(" ")[0]}<span aria-hidden="true" className="mt-[.4em] ml-0.5 size-[.32em] rounded-full bg-brand" /><span className="sr-only"> {config.storeName.split(" ").slice(1).join(" ")}</span></Link>;

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const [s, cid, all, pages, delivery] = await Promise.all([getSession(), cartId(), shopCategories(), db.select({ slug: contentPages.slug, title: contentPages.title }).from(contentPages).orderBy(contentPages.title), deliveryFacts()]);
  const cart = cid ? await cartView(db, cid) : null, count = cart?.items.reduce((a, i) => a + i.qty, 0) ?? 0;
  const cats = all.map((c) => ({ slug: c.slug, name: c.name, image: c.image })), popular = POPULAR.flatMap((x) => cats.filter((c) => c.slug === x));
  const bar = "inline-flex min-h-12 items-center whitespace-nowrap hover:underline underline-offset-4", foot = "inline-flex min-h-11 items-center text-white/80 hover:text-white hover:underline";
  return (
    <div className="flex min-h-screen flex-col bg-lightest">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
      <header className="on-ink relative z-40 bg-ink text-white md:sticky md:top-0">
        <div className={`${WRAP} flex flex-wrap items-center gap-x-3 gap-y-2 py-2 md:gap-x-8 md:py-3`}>
          <Departments items={cats} compact />
          <Logo />
          <form action="/shop" role="search" className="order-last mb-1 flex w-full rounded-full bg-white text-darkest md:order-none md:mb-0 md:w-auto md:flex-1">
            <input className="min-h-12 min-w-0 flex-1 rounded-l-full bg-transparent px-5 placeholder:text-dark" type="search" name="q" aria-label="Search products" placeholder="Search products and brands" />
            <button aria-label="Search" className="grid w-16 place-items-center rounded-full bg-brand text-ink hover:bg-brand-soft"><Search className="size-5" /></button>
          </form>
          <nav aria-label="Account" className="ml-auto flex items-center gap-5 md:gap-7">
            {s?.user.kind === "staff" && <Link className={`${bar} hidden lg:inline-flex`} href="/staff">Staff portal</Link>}
            <Link href={s ? "/account" : "/login"} className="inline-flex min-h-12 min-w-8 items-center gap-2 hover:underline underline-offset-4"><User /><span className="sr-only sm:not-sr-only">{s ? "Account" : "Sign in"}</span></Link>
            <Link href="/cart" className="inline-flex min-h-12 items-center gap-3 hover:underline underline-offset-4"><span className="relative"><Cart className="size-7" />{count > 0 && <span aria-hidden="true" className="absolute -top-1.5 -right-2.5 grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-xs font-bold text-ink">{count}</span>}</span><span className="sr-only sm:not-sr-only">Cart<span className="sr-only">, {count} {count === 1 ? "item" : "items"}</span></span></Link>
          </nav>
        </div>
      </header>
      <div className="hidden border-b border-light bg-white md:block"><div className={`${WRAP} relative flex items-center gap-7`}>
        <Departments items={cats} />
        <nav aria-label="Popular departments" className="flex gap-7 overflow-hidden">{popular.map((c, i) => <Link key={c.slug} className={`${bar} ${i > 2 ? "hidden lg:inline-flex" : ""} ${i > 4 ? "lg:hidden xl:inline-flex" : ""}`} href={`/shop?category=${c.slug}`}>{c.name}</Link>)}</nav>
        {delivery.freeOver !== null && <Link href="/pages/delivery" className={`${bar} ml-auto hidden gap-2 text-sm lg:inline-flex`}><Truck className="size-5" />Free delivery over {formatPrice(delivery.freeOver)}</Link>}
      </div></div>
      <main id="main" className={`${WRAP} flex-1 pt-5 pb-16 md:pt-7 md:pb-24`}>{children}</main>
      <footer className="on-ink bg-ink text-white">
        <div className={`${WRAP} grid gap-x-8 gap-y-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.8fr_1fr_1fr_1fr]`}>
          <div><Logo /><p className="mt-2 max-w-xs text-white/80">Laptops, PC parts and accessories for work and play.</p>{!s && <Link href="/register" className="btn mt-6">Create an account</Link>}</div>
          <nav aria-label="Departments"><h2 className="mb-2 text-base sm:text-base">Departments</h2><ul>{popular.slice(0, 5).map((c) => <li key={c.slug}><Link className={foot} href={`/shop?category=${c.slug}`}>{c.name}</Link></li>)}<li><Link className={foot} href="/categories">All departments</Link></li></ul></nav>
          <nav aria-label="Orders"><h2 className="mb-2 text-base sm:text-base">Orders</h2><ul><li><Link className={foot} href="/track">Find an order</Link></li><li><Link className={foot} href={s ? "/account" : "/login"}>{s ? "Account" : "Sign in"}</Link></li><li><Link className={foot} href="/cart">Cart</Link></li></ul></nav>
          <nav aria-label="Help"><h2 className="mb-2 text-base sm:text-base">Help</h2><ul>{pages.map((p) => <li key={p.slug}><Link className={foot} href={`/pages/${p.slug}`}>{p.title}</Link></li>)}<li><Link className={foot} href="/contact">Contact us</Link></li></ul></nav>
        </div>
        <p className="border-t border-white/15"><span className={`${WRAP} block py-5 text-sm text-white/80`}>© {new Date().getFullYear()} {config.storeName}</span></p>
      </footer>
    </div>
  );
}
