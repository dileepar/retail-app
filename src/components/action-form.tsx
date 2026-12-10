"use client";
import { startTransition, useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/lib/action";

type Props = { action: (s: ActionState, f: FormData) => Promise<ActionState>; submit: string; variant?: "btn" | "btn-2" | "btn-3"; className?: string; confirm?: string; children?: React.ReactNode; inline?: boolean; /** Places the message and button somewhere other than above and below the fields. */ layout?: (alert: React.ReactNode, button: React.ReactNode) => React.ReactNode };
/** Submits without React's automatic reset, so nothing typed is lost when the server finds a problem. */
export function ActionForm({ action, submit, variant = "btn", className = "", confirm, children, inline, layout }: Props) {
  const [state, dispatch, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null), dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (state.ok) form.current?.reset();
    // On a long form the message can be off screen.
    if (state.error) form.current?.querySelector("[role=alert]")?.scrollIntoView({ block: "nearest" });
  }, [state]);
  const send = () => { const f = new FormData(form.current!); startTransition(() => dispatch(f)); };
  const alert = <>
      {state.error && <p role="alert" className="w-full scroll-mt-28 rounded-lg border-l-4 border-error bg-lightest p-3 text-error"><strong>⚠ Problem:</strong> {state.error}</p>}
      {state.ok && <p role="status" className="w-full rounded-lg border-l-4 border-success bg-lightest p-3 text-success">✓ {state.ok}</p>}
  </>;
  const button = <button className={variant} aria-busy={pending}>{pending ? "Working…" : submit}</button>;
  return (
    <form ref={form} action={dispatch} className={`${layout ? "" : inline ? "flex flex-wrap items-end gap-3" : "space-y-4"} ${className}`}
      onSubmit={(e) => { e.preventDefault(); if (pending) return; if (confirm) dialog.current?.showModal(); else send(); }}>
      {layout ? layout(alert, button) : <>{alert}{children}{button}</>}
      {confirm && (
        <dialog ref={dialog} className="m-auto max-w-md rounded-xl p-6 backdrop:bg-black/40">
          <p className="mb-6 text-darkest">{confirm}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={() => { dialog.current?.close(); send(); }}>{submit}</button>
            <button type="button" className="btn-2" onClick={() => dialog.current?.close()}>Go back</button>
          </div>
        </dialog>
      )}
    </form>
  );
}
