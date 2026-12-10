"use client";
import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { addToCart } from "@/app/(shop)/actions";
import { Check } from "./icons";
import { Stepper } from "./stepper";
type V = { id: string; name: string; price: string; available: number };
/** Product page: choose an option and quantity. On phones the price and button also stay at the bottom of the screen. */
export function BuyForm({ name, variants }: { name: string; variants: V[] }) {
  const [state, dispatch, pending] = useActionState(addToCart, {});
  const [qty, setQty] = useState(1), [id, setId] = useState(() => variants.find((v) => v.available > 0)!.id);
  const v = variants.find((x) => x.id === id)!, label = pending ? "Adding…" : "Add to cart";
  return <>
    <form id="buy" action={dispatch} onSubmit={(e) => { e.preventDefault(); if (pending) return; const f = new FormData(e.currentTarget); startTransition(() => dispatch(f)); }}>
      <p className="display text-4xl tabular-nums sm:text-5xl">{v.price}</p>
      <p className="mt-1 text-sm text-dark">Tax and delivery are added at checkout</p>
      <p className={`mt-4 flex items-center gap-2 font-bold ${v.available <= 5 ? "text-warning" : "text-success"}`}><Check className="size-5" />{v.available <= 5 ? `Only ${v.available} left` : "In stock"}</p>
      {variants.length === 1 ? <input type="hidden" name="variant" value={id} readOnly /> : <fieldset className="mt-4"><legend className="mb-2 font-bold">Option</legend>
        {variants.map((x) => x.available > 0
          ? <label key={x.id} className="flex min-h-12 items-center gap-3 border-b border-light"><input type="radio" name="variant" value={x.id} checked={x.id === id} onChange={() => setId(x.id)} className="size-5" /><span className="mr-auto">{x.name}</span><span className="font-bold">{x.price}</span></label>
          : <div key={x.id} className="flex min-h-12 items-center border-b border-light pl-8 text-dark"><span className="mr-auto">{x.name}</span>Out of stock</div>)}
      </fieldset>}
      <div className="mt-5 flex flex-wrap gap-3"><Stepper label={`Quantity of ${name}`} value={qty} onChange={setQty} max={v.available} /><button className="btn hidden flex-1 lg:inline-flex" aria-busy={pending}>{label}</button></div>
      {state.error && <p role="alert" className="mt-4 rounded-lg border-l-4 border-error bg-lightest p-3 text-error"><strong>⚠ Problem:</strong> {state.error}</p>}
      {state.ok && <p role="status" className="mt-4 rounded-lg border-l-4 border-success bg-lightest p-3 text-success">✓ {state.ok}. <Link href="/cart">View cart</Link></p>}
    </form>
    <div id="buy-bar" className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-4 border-t border-light bg-white px-4 py-3 lg:hidden"><p className="text-xl font-bold tabular-nums">{v.price}</p><button form="buy" className="btn flex-1" aria-busy={pending}>{state.ok && !pending ? <><Check className="size-5" />Added</> : label}</button></div>
  </>;
}
