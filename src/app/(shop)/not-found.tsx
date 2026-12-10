import Link from "next/link";
import { Search } from "@/components/icons";
export default function NotFound() { return <div className="rounded-3xl bg-white px-6 py-14 text-center"><span className="mx-auto grid size-20 place-items-center rounded-full bg-brand"><Search className="size-9" /></span><h1 className="mt-5">We can’t find that page</h1><p className="mx-auto mt-2 max-w-sm text-dark">It may have moved, or the product may no longer be sold.</p><Link href="/shop" className="btn mt-6">See all products</Link></div>; }
