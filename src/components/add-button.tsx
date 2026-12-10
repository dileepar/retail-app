"use client";
import { startTransition, useActionState } from "react";
import { addToCart } from "@/app/(shop)/actions";
import { Cart, Check } from "./icons";
/** Round cart button on product cards. Only for products with a single variant in stock. */
export function AddButton({ variantId, name }: { variantId: string; name: string }) {
  const [state, dispatch, pending] = useActionState(addToCart, {});
  return (
    <form className="relative z-10" action={dispatch} onSubmit={(e) => { e.preventDefault(); if (pending) return; const f = new FormData(e.currentTarget); startTransition(() => dispatch(f)); }}>
      <input type="hidden" name="variant" value={variantId} /><input type="hidden" name="qty" value="1" />
      <button aria-label={`Add ${name} to cart`} aria-busy={pending} className={`grid size-12 place-items-center rounded-full transition-colors hover:bg-ink hover:text-white aria-busy:opacity-60 ${state.ok ? "bg-ink text-white" : "bg-brand"}`}>{state.ok && !pending ? <Check className="size-5" /> : <Cart className="size-5" />}</button>
      <span role="status" className={state.error ? "absolute right-0 bottom-full mb-1 w-40 rounded-lg bg-ink p-2 text-sm text-white" : "sr-only"}>{state.error ?? state.ok}</span>
    </form>
  );
}
