import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import Link from "next/link";
import { SplitCard } from "@/components/split-card";
import { Field, Textarea } from "@/components/ui";
import { getSession } from "@/lib/session";
import { contact } from "../actions";
export const metadata: Metadata = { title: "Contact us" };
export default async function Contact() { const s = await getSession(); return <SplitCard title="Contact us" image="CON-003" aside={<><h2>Quick answers</h2><ul className="mt-3"><li><Link className="inline-flex min-h-11 items-center" href="/track">Find an order</Link></li><li><Link className="inline-flex min-h-11 items-center" href="/pages/delivery">Delivery times and costs</Link></li><li><Link className="inline-flex min-h-11 items-center" href="/pages/returns">How returns work</Link></li></ul></>}><ActionForm action={contact} submit="Send message"><Field label="Email" name="email" type="email" autoComplete="email" defaultValue={s?.user.email} /><Field label="Order number" name="order" required={false} className="max-w-48" /><Field label="Subject" name="subject" /><Textarea label="Message" name="message" rows={6} /></ActionForm></SplitCard>; }
