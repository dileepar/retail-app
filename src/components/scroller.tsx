"use client";
import { useRef } from "react";
import { Left, Right } from "./icons";
/** A row of cards that scrolls sideways, with buttons for people without a touch screen. */
export function Scroller({ title, action, label, fits, children }: { title: React.ReactNode; action?: React.ReactNode; label: string; /** Everything is already visible on very wide screens. */ fits?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const go = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const side = "hidden size-12 place-items-center rounded-full bg-white hover:bg-ink hover:text-white md:grid";
  return <>
    <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-1">{title}{action}<div className={`ml-auto flex gap-2 ${fits ? "xl:hidden" : ""}`}><button type="button" className={side} aria-label={`Back: ${label}`} onClick={() => go(-1)}><Left className="size-5" /></button><button type="button" className={side} aria-label={`Forward: ${label}`} onClick={() => go(1)}><Right className="size-5" /></button></div></div>
    <ul ref={ref} aria-label={label} className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pt-1 pb-4 [scrollbar-width:none] md:-mx-1 md:scroll-px-1 md:gap-4 md:px-1">{children}</ul>
  </>;
}
