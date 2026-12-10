import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { Field, Hidden, Sheet } from "@/components/ui";
import { reset } from "../actions";
export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };
export default async function Reset({ searchParams }: { searchParams: Promise<{ token?: string }> }) { const { token = "" } = await searchParams; return <Sheet className="max-w-xl"><div className="stack"><h1>Choose a new password</h1><ActionForm action={reset} submit="Change password"><Hidden token={token} /><Field label="New password" hint="At least 10 characters" name="password" type="password" minLength={10} autoComplete="new-password" /></ActionForm></div></Sheet>; }
