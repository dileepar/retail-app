import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { AccountPerks, SplitCard } from "@/components/split-card";
import { Field, Hidden } from "@/components/ui";
import { login } from "../actions";
export const metadata: Metadata = { title: "Sign in" };
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const { next = "", reset } = await searchParams;
  return <SplitCard title="Sign in" image="KBM-011" aside={<AccountPerks />}>{reset && <p role="status">✓ Password changed. Sign in with the new one.</p>}
    <ActionForm action={login} submit="Sign in"><Hidden next={next} /><Field label="Email" name="email" type="email" autoComplete="email" /><Field label="Password" name="password" type="password" autoComplete="current-password" /></ActionForm>
    <p><Link href="/forgot">Reset a forgotten password</Link></p><p>New here? <Link href={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link></p></SplitCard>;
}
