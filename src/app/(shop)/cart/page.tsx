import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { CartLine } from "@/components/cart-line";
import { Cart as CartIcon, Check, Truck } from "@/components/icons";
import { Shelf } from "@/components/product-grid";
import { ProductImage } from "@/components/product-image";
import { Field, Money } from "@/components/ui";
import { db } from "@/db";
import { formatMoney, formatPrice } from "@/lib/core";
import { cartId } from "@/lib/session";
import { cartView } from "@/modules/cart";
import { listStorefront } from "@/modules/catalog";
import { applyCoupon } from "../actions";
export const metadata: Metadata = { title: "Cart" };
export default async function Cart() {
  const id = await cartId(), c = id ? await cartView(db, id) : null;
  if (!c?.items.length) return <>
    <div className="rounded-3xl bg-white px-6 py-14 text-center"><span className="mx-auto grid size-20 place-items-center rounded-full bg-brand"><CartIcon className="size-9" /></span><h1 className="mt-5">Your cart is empty</h1><Link className="btn mt-6" href="/shop">Shop all products</Link></div>
    <Shelf title="New in" items={(await listStorefront({ inStock: true })).items} showCategory />
  </>;
  const blocked = c.items.some((i) => i.problem), count = c.items.reduce((a, i) => a + i.qty, 0);
  const free = c.methods.find((m) => m.freeOver !== null)?.freeOver ?? null, spent = c.totals.subtotal - c.totals.discount;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_23rem]">
      <div className="rounded-3xl bg-white p-5 sm:p-8">
        <h1 className="flex flex-wrap items-baseline gap-x-3">Cart<span className="text-base font-normal tracking-normal text-dark [font-stretch:100%]">{count} {count === 1 ? "item" : "items"}</span></h1>
        <ul className="mt-4">{c.items.map((i) => (
          <li key={i.variantId} className="grid grid-cols-[5rem_1fr] gap-x-4 border-t border-light py-5 sm:grid-cols-[7rem_1fr_auto] sm:gap-x-6">
            <div className="size-20 overflow-hidden sm:size-28"><ProductImage src={i.image} /></div>
            <div>
              <h2 className="text-base [font-stretch:100%] sm:text-lg"><Link className="plain underline-offset-2 hover:underline" href={`/p/${i.slug}`}>{i.product}</Link></h2>
              {(i.variant !== "Standard" || i.qty > 1) && <p className="text-dark">{[i.variant !== "Standard" && i.variant, i.qty > 1 && `${formatMoney(i.unitPrice)} each`].filter(Boolean).join(", ")}</p>}
              {i.problem && <p className="font-bold text-error">⚠ {i.problem}</p>}
              {!i.problem && i.seenPrice !== i.unitPrice && <p className="font-bold text-warning">• Price changed from {formatMoney(i.seenPrice)}</p>}
              <div className="mt-3"><CartLine variantId={i.variantId} name={i.product} qty={i.qty} max={i.available} /></div>
            </div>
            <p className="col-start-2 mt-2 text-lg font-bold sm:col-start-3 sm:mt-0"><span className="sr-only">Line total: </span><Money v={i.unitPrice * i.qty} /></p>
          </li>))}
        </ul>
      </div>
      <aside aria-label="Order summary" className="space-y-5 rounded-3xl bg-white p-5 sm:p-8 lg:sticky lg:top-24">
        <h2>Summary</h2>
        {free !== null && (spent >= free
          ? <p className="flex items-center gap-3 rounded-2xl bg-brand-soft p-4 font-bold"><Check className="size-5 shrink-0" />You’ve got free delivery</p>
          : <div className="rounded-2xl bg-brand-soft p-4"><p className="flex items-center gap-3 font-bold"><Truck className="size-5 shrink-0" />Spend {formatPrice(free - spent)} more for free delivery</p><div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-ink" style={{ width: `${Math.max(4, Math.round((spent / free) * 100))}%` }} /></div></div>)}
        <dl className="grid grid-cols-[1fr_auto] gap-y-2"><dt>Items</dt><dd className="text-right"><Money v={c.totals.subtotal} /></dd>
          {c.totals.discount > 0 && <><dt className="text-success">{c.totals.promo!.name}</dt><dd className="text-right text-success">−<Money v={c.totals.discount} /></dd></>}
          <dt>Tax</dt><dd className="text-right"><Money v={c.totals.tax} /></dd>
          <dt className="mt-2 border-t border-light pt-3 pr-6 font-bold">Total before delivery</dt><dd className="mt-2 border-t border-light pt-3 text-right text-xl font-bold"><Money v={c.totals.total} /></dd></dl>
        {blocked ? <p className="font-bold text-error">⚠ Fix the marked items to continue</p> : <Link className="btn w-full" href="/checkout">Go to checkout</Link>}
        <details open={!!c.cart?.coupon}><summary className="min-h-11 cursor-pointer py-2 text-primary underline underline-offset-2">Add a discount code</summary>
          {c.cart?.coupon && !c.couponApplied && <p className="mb-2 text-dark">Code {c.cart.coupon} is saved but doesn’t give the best price on this cart, so it isn’t used.</p>}
          <ActionForm action={applyCoupon} submit="Apply code" variant="btn-2" inline><Field label="Discount code" name="code" defaultValue={c.cart?.coupon ?? ""} required={false} className="min-w-40 flex-1" /></ActionForm></details>
      </aside>
    </div>
  );
}
