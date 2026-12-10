import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { AccountPerks, SplitCard } from "@/components/split-card";
import { Field, Hidden } from "@/components/ui";
import { register } from "../actions";
export const metadata: Metadata = { title: "Create an account" };
export default async function Register({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "" } = await searchParams;
  return <SplitCard title="Create an account" image="CON-003" aside={<AccountPerks />}><ActionForm action={register} submit="Create account"><Hidden next={next} /><Field label="Full name" name="name" autoComplete="name" /><Field label="Email" name="email" type="email" autoComplete="email" /><Field label="Password" hint="At least 10 characters" name="password" type="password" minLength={10} autoComplete="new-password" /><label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="optin" value="1" className="size-5" />Send news and offers</label></ActionForm><p>Have an account? <Link href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link></p></SplitCard>;
}
