"use client";
import { useId, useRef, useState } from "react";
export function Tabs({ label, title, tabs }: { label: string; title?: React.ReactNode; tabs: { name: string; panel: React.ReactNode }[] }) {
  const [on, setOn] = useState(0), id = useId(), refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = (on + step + tabs.length) % tabs.length;
    e.preventDefault(); setOn(next); refs.current[next]?.focus();
  };
  return <>
    <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3">{title}
      <div role="tablist" aria-label={label} onKeyDown={move} className="flex gap-1 rounded-full bg-white p-1">
        {tabs.map((t, i) => <button key={t.name} ref={(el) => { refs.current[i] = el; }} role="tab" id={`${id}-t${i}`} aria-controls={`${id}-p${i}`} aria-selected={i === on} tabIndex={i === on ? 0 : -1} onClick={() => setOn(i)} className={`min-h-11 rounded-full px-4 font-bold whitespace-nowrap sm:px-5 ${i === on ? "bg-ink text-white" : "text-dark hover:text-darkest"}`}>{t.name}</button>)}
      </div>
    </div>
    {tabs.map((t, i) => <div key={t.name} role="tabpanel" id={`${id}-p${i}`} aria-labelledby={`${id}-t${i}`} hidden={i !== on}>{t.panel}</div>)}
  </>;
}
