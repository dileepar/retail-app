"use client";
import { useRouter } from "next/navigation";
export function SortSelect({ value, urls }: { value: string; urls: { value: string; label: string; href: string }[] }) {
  const router = useRouter();
  return <label className="flex items-center gap-3"><span className="whitespace-nowrap">Sort by</span><select className="input w-auto" value={value} onChange={(e) => router.push(urls.find((u) => u.value === e.target.value)!.href)}>{urls.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</select></label>;
}
