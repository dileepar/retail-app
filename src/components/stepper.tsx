"use client";
import { Minus, Plus } from "./icons";
/** Quantity control. `onCommit` fires on the buttons, and when a typed number is finished. */
export function Stepper({ label, value, onChange, onCommit, max = 99 }: { label: string; value: number; onChange: (n: number) => void; onCommit?: (n: number) => void; max?: number }) {
  const top = Math.max(1, Math.min(99, max)), fit = (n: number) => Math.min(top, Math.max(1, Math.trunc(n) || 1));
  const set = (n: number) => { const v = fit(n); onChange(v); if (v !== value) onCommit?.(v); };
  const side = "grid size-12 shrink-0 place-items-center rounded-full hover:bg-lightest";
  return (
    <div className="stepper inline-flex items-center rounded-full border border-medium bg-white">
      <button type="button" className={side} aria-label={`Fewer: ${label}`} onClick={() => set(value - 1)}><Minus className="size-4" /></button>
      <input type="number" name="qty" aria-label={label} min={1} max={top} value={value} onChange={(e) => onChange(fit(Number(e.target.value)))} onBlur={() => onCommit?.(value)} onKeyDown={(e) => { if (e.key === "Enter" && onCommit) { e.preventDefault(); onCommit(value); } }} className="h-12 w-9 bg-transparent text-center font-bold tabular-nums" />
      <button type="button" className={side} aria-label={`More: ${label}`} onClick={() => set(value + 1)}><Plus className="size-4" /></button>
    </div>
  );
}
