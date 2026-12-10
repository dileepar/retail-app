"use client";
import { useState } from "react";
import { ActionForm } from "./action-form";
import { ProductImage } from "./product-image";
import { submitOrder } from "@/app/(shop)/actions";
type Method = { id: string; name: string; description: string; price: string; total: string; totalMinor: number };
type Item = { id: string; image: string | null; name: string; qty: number; price: string };
/** The total shown here is only a promise check: the server recalculates and refuses if it differs. */
export function CheckoutForm({ methods, orderKey, fields, items, rows, signedIn }: { methods: Method[]; orderKey: string; fields: React.ReactNode; items: Item[]; rows: [string, string][]; signedIn: boolean }) {
  const [id, setId] = useState(methods[0]?.id), [key] = useState(orderKey), m = methods.find((x) => x.id === id) ?? methods[0];
  const box = "rounded-3xl bg-white p-5 sm:p-8";
  return (
    <ActionForm action={submitOrder} submit="Place order and pay" className="mt-5" layout={(alert, button) => (
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_25rem]">
        <a href="#order" className="plain flex min-h-14 items-center justify-between rounded-2xl bg-white px-5 font-bold lg:hidden"><span className="underline underline-offset-2">See your order</span><span className="tabular-nums">{m.total}</span></a>
        <div className="space-y-4">
          <input type="hidden" name="key" value={key} /><input type="hidden" name="total" value={m.totalMinor} />
          <section className={`${box} space-y-4`}><h2>Contact and address</h2>{fields}
            {signedIn && <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="saveAddress" value="1" className="size-5" />Save this address</label>}
          </section>
          <fieldset className={box}><legend className="sr-only">Delivery</legend><h2 aria-hidden="true" className="mb-4">Delivery</h2><div className="space-y-3">{methods.map((x) => (
            <label key={x.id} className="flex min-h-16 cursor-pointer items-center gap-4 rounded-2xl border-2 border-light px-4 py-3 has-checked:border-ink has-checked:bg-brand-soft"><input type="radio" name="delivery" value={x.id} checked={x.id === m.id} onChange={() => setId(x.id)} className="size-5 shrink-0 accent-ink" /><span className="mr-auto leading-snug"><span className="block font-bold">{x.name}</span><span className="text-dark">{x.description}</span></span><span className="font-bold">{x.price}</span></label>))}</div>
          </fieldset>
        </div>
        <aside id="order" aria-label="Your order" className={`${box} scroll-mt-4 space-y-5 lg:sticky lg:top-24`}>
          <h2>Your order</h2>
          <ul className="max-h-72 space-y-4 overflow-y-auto">{items.map((i) => <li key={i.id} className="flex items-center gap-4"><span className="size-14 shrink-0 overflow-hidden"><ProductImage src={i.image} /></span><span className="mr-auto leading-snug">{i.name}<span className="block text-sm text-dark">Quantity {i.qty}</span></span><span className="tabular-nums">{i.price}</span></li>)}</ul>
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 border-t border-light pt-4" aria-live="polite">{[...rows, ["Delivery", m.price]].map(([a, b]) => <div key={a} className="contents"><dt>{a}</dt><dd className="text-right tabular-nums">{b}</dd></div>)}<dt className="mt-2 border-t border-light pt-3 pr-6 font-bold">Total</dt><dd className="mt-2 border-t border-light pt-3 text-right text-xl font-bold tabular-nums">{m.total}</dd></dl>
          {alert}
          <div className="[&>button]:w-full">{button}</div>
          <p className="text-sm text-dark">You’ll pay on the next page.</p>
        </aside>
      </div>
    )} />
  );
}
