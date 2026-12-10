"use client";
import { startTransition, useActionState, useEffect, useState } from "react";
import { updateCart } from "@/app/(shop)/actions";
import { Stepper } from "./stepper";
/** Quantity and remove controls for one cart line. The new quantity is saved straight away. */
export function CartLine({ variantId, name, qty, max }: { variantId: string; name: string; qty: number; max: number }) {
  const [state, dispatch, pending] = useActionState(updateCart, {});
  const [n, setN] = useState(qty);
  useEffect(() => setN(qty), [qty, state]);
  const save = (q: number) => { if (q === qty) return; const f = new FormData(); f.set("variant", variantId); f.set("qty", String(q)); startTransition(() => dispatch(f)); };
  return (
    <div aria-busy={pending} className="aria-busy:opacity-60">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Stepper label={`Quantity of ${name}`} value={n} onChange={setN} onCommit={save} max={Math.max(max, qty)} />
        <button type="button" className="min-h-12 text-primary underline underline-offset-2" onClick={() => save(0)}>Remove<span className="sr-only"> {name}</span></button>
      </div>
      <span role="status" className={state.error ? "mt-2 block font-bold text-error" : "sr-only"}>{state.error ? `⚠ ${state.error}` : state.ok}</span>
    </div>
  );
}
