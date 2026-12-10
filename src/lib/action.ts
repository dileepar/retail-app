import "server-only";
import { revalidatePath } from "next/cache";
import { can, type Permission } from "@/modules/permissions";
import type { Actor } from "@/modules/audit";
import { DomainError, fail, parseMoney } from "./core";
import { getSession } from "./session";

export type ActionState = { error?: string; ok?: string };
type Out = Promise<ActionState | string | void>;

const pgCode = (e: unknown): string | undefined => { const x = e as { code?: string; cause?: unknown }; return x?.code && /^\d{5}$/.test(x.code) ? x.code : x?.cause ? pgCode(x.cause) : undefined; };
async function run(fn: () => Out): Promise<ActionState> {
  try {
    const r = await fn();
    revalidatePath("/", "layout");
    return typeof r === "string" ? { ok: r } : r ?? { ok: "Saved" };
  } catch (e) {
    const code = pgCode(e);
    const msg = e instanceof DomainError ? e.message : code === "23505" ? "That already exists. Use a different name or code" : code === "23514" || code === "22P02" || code === "23503" ? "That change isn’t allowed. Check the values and try again" : null;
    if (!msg) throw e; // redirects and real faults
    revalidatePath("/", "layout");
    return { error: msg };
  }
}
export const publicAction = (fn: (f: FormData) => Out) => async (_: ActionState, f: FormData) => run(() => fn(f));
/** Every staff action checks the session, the second factor and the permission on the server. */
export const staffAction = (perm: Permission, fn: (f: FormData, actor: Actor) => Out) => async (_: ActionState, f: FormData) => run(async () => {
  const s = await getSession();
  if (!s || s.user.kind !== "staff" || !s.ready) return fail("Sign in again to continue");
  if (!can(s.user.role, perm)) return fail("You don’t have permission to do this");
  return fn(f, { id: s.user.id, label: s.user.email });
});

// Form readers
export const str = (f: FormData, k: string, max = 5000) => { const v = f.get(k); return typeof v === "string" ? v.trim().slice(0, max) : ""; };
export const need = (f: FormData, k: string, label: string) => str(f, k) || fail(`${label} is required`);
export const uuid = (f: FormData, k: string) => { const v = str(f, k); return /^[0-9a-f-]{36}$/i.test(v) ? v : fail("Something is missing. Reload the page and try again"); };
export const int = (f: FormData, k: string, label = k) => { const v = str(f, k); return /^\d{1,9}$/.test(v) ? Number(v) : fail(`${label} must be a whole number`); };
export const money = (f: FormData, k: string) => parseMoney(str(f, k));
export const oneOf = <T extends string>(f: FormData, k: string, all: readonly T[]) => { const v = str(f, k) as T; return all.includes(v) ? v : fail("Choose one of the options"); };
export const date = (f: FormData, k: string) => { const v = str(f, k); if (!v) return null; const d = new Date(v); return isNaN(+d) ? fail("That date isn’t valid") : d; };
export const emailOf = (f: FormData) => { const v = str(f, "email", 200).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : fail("Email address isn’t valid. Check for typos"); };
/** Reads inputs named "qty:<line id>". */
export const quantities = (f: FormData, prefix = "qty") => [...f.keys()].filter((k) => k.startsWith(prefix + ":")).map((k) => ({ lineId: k.slice(prefix.length + 1), qty: str(f, k) ? int(f, k, "Quantity") : 0 }));
export async function csvFile(f: FormData, k: string) { const x = f.get(k); if (!(x instanceof File) || !x.size) return fail("Choose a CSV file"); if (x.size > 4e6) return fail("The file is over 4 MB"); return x.text(); }
