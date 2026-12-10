"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Menu } from "./icons";
type Item = { slug: string; name: string; image: string | null };
/** Departments menu: a button in the bar on wide screens, an icon in the header on phones. Closes on a link, Escape, or a click elsewhere. */
export function Departments({ items, compact }: { items: Item[]; compact?: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => { if (ref.current) ref.current.open = false; };
  useEffect(() => {
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && ref.current?.open) { close(); ref.current.querySelector("summary")?.focus(); } };
    document.addEventListener("click", click); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("click", click); document.removeEventListener("keydown", key); };
  }, []);
  return (
    <details ref={ref} className={compact ? "md:hidden" : "group"}>
      <summary className={`flex min-h-12 cursor-pointer list-none items-center gap-3 font-bold [&::-webkit-details-marker]:hidden ${compact ? "-ml-2 w-12 justify-center" : "-ml-4 rounded-full px-4 underline-offset-4 hover:underline group-open:bg-lightest"}`}><Menu className="size-6" />{compact ? <span className="sr-only">All departments</span> : "All departments"}</summary>
      <div className={`absolute top-full z-30 overflow-y-auto bg-white p-3 text-darkest shadow-lift ${compact ? "inset-x-0 max-h-[75vh]" : "left-4 max-h-[80vh] w-[min(62rem,calc(100vw-2rem))] rounded-3xl border border-light p-5"}`}>
        <ul className={`grid gap-1 ${compact ? "grid-cols-2" : "grid-cols-3 lg:grid-cols-4"}`}>
          {items.map((c) => <li key={c.slug}><Link onClick={close} href={`/shop?category=${c.slug}`} className="flex min-h-14 items-center gap-3 rounded-xl p-2 leading-tight hover:bg-lightest">{c.image && <img src={c.image} alt="" loading="lazy" className="size-11 shrink-0 object-contain mix-blend-multiply" />}{c.name}</Link></li>)}
        </ul>
        <Link onClick={close} href="/shop" className="btn mt-3 w-full">Browse all products</Link>
      </div>
    </details>
  );
}
