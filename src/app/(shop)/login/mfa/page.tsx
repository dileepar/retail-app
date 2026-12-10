import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Field, Sheet } from "@/components/ui";
import { config } from "@/lib/config";
import { getSession } from "@/lib/session";
import { startMfa, verifyMfa } from "../../actions";
export const metadata: Metadata = { title: "Two-step sign-in" };
export default async function Mfa() {
  const s = await getSession();
  if (!s || s.user.kind !== "staff") redirect("/login");
  const u = s.user;
  return <Sheet className="max-w-xl"><div className="stack"><h1>Two-step sign-in</h1>
    {!u.totpEnabled && !u.totpSecret && <><p>Staff accounts need an authenticator app, such as Google Authenticator or 1Password.</p><ActionForm action={startMfa} submit="Set up authenticator" /></>}
    {!u.totpEnabled && u.totpSecret && <div className="card"><p>Add a new account in your authenticator app and type this key:</p><p className="my-3 break-all font-mono font-bold">{u.totpSecret.match(/.{4}/g)!.join(" ")}</p><a href={`otpauth://totp/${encodeURIComponent(`${config.storeName}:${u.email}`)}?secret=${u.totpSecret}&issuer=${encodeURIComponent(config.storeName)}`}>Open in an authenticator app</a></div>}
    {u.totpSecret && <ActionForm action={verifyMfa} submit="Confirm code"><Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" className="w-40" /></ActionForm>}
  </div></Sheet>;
}
