import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import Link from "next/link";
import { SplitCard } from "@/components/split-card";
import { Field } from "@/components/ui";
import { findOrder } from "../actions";
export const metadata: Metadata = { title: "Find an order" };
export default function Track() { return <SplitCard title="Find an order" intro="We’ll email you a private link to the order." image="KBM-011" aside={<><h2>Can’t find the order number?</h2><p className="mt-3"><Link href="/login">Sign in</Link> to see all your orders, or <Link href="/contact">contact us</Link> and we’ll look it up.</p></>}><ActionForm action={findOrder} submit="Email order link"><Field label="Order number" name="number" hint="Starts with R, like R1001" className="max-w-48" /><Field label="Email" name="email" type="email" autoComplete="email" /></ActionForm></SplitCard>; }
