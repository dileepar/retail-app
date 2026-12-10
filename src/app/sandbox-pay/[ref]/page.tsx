import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Hidden } from "@/components/ui";
import { db } from "@/db";
import { sandboxTransactions } from "@/db/schema";
import { config } from "@/lib/config";
import { formatMoney } from "@/lib/core";
import { safeNext } from "@/lib/session";
import { sandboxPay } from "../../(shop)/actions";
export default async function SandboxPay({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const [t] = config.allowSandbox ? await db.select().from(sandboxTransactions).where(eq(sandboxTransactions.ref, ref)) : [];
  if (!t || t.kind !== "charge") notFound();
  if (t.status !== "pending") redirect(safeNext(t.returnUrl ?? "/", "/"));
  return <main className="mx-auto max-w-md p-8 stack"><p className="rounded-lg bg-lightest p-3 font-bold">Test payment. No money moves.</p><h1>Pay {formatMoney(t.amount)}</h1>
    <ActionForm action={sandboxPay} submit="Pay now"><Hidden charge={ref} outcome="pay" /></ActionForm>
    <h2>Simulate a problem</h2>
    {[["decline", "Decline payment"], ["duplicate", "Pay, confirm twice"], ["silent", "Pay, lose confirmation"]].map(([o, l]) => <ActionForm key={o} action={sandboxPay} submit={l} variant="btn-2"><Hidden charge={ref} outcome={o} /></ActionForm>)}
  </main>;
}
