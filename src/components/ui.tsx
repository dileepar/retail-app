import Link from "next/link";
import { formatMoney } from "@/lib/core";

export function Field({ label, hint, name, type = "text", defaultValue, required = true, autoComplete, children, className = "", ...rest }: { label: string; hint?: string; name: string; type?: string; defaultValue?: string | number; required?: boolean; autoComplete?: string; children?: React.ReactNode; className?: string } & Record<string, unknown>) {
  return (
    <label className={`block ${className}`}>
      <span className="font-bold">{label}</span>{!required && <span className="text-dark"> (optional)</span>}
      {hint && <span className="block text-dark text-[0.9em]">{hint}</span>}
      <span className="mt-1 block">{children ?? <input className="input" name={name} type={type} defaultValue={defaultValue} required={required} autoComplete={autoComplete} {...rest} />}</span>
    </label>
  );
}
export const Select = ({ name, options, defaultValue, label }: { name: string; options: [string, string][]; defaultValue?: string; label: string }) => (
  <Field label={label} name={name}><select className="input" name={name} defaultValue={defaultValue}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
);
export const Textarea = ({ name, label, defaultValue, required = true, rows = 4, hint }: { name: string; label: string; defaultValue?: string; required?: boolean; rows?: number; hint?: string }) => (
  <Field label={label} name={name} required={required} hint={hint}><textarea className="input" name={name} rows={rows} defaultValue={defaultValue} required={required} /></Field>
);
export const Hidden = (p: Record<string, string>) => <>{Object.entries(p).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} readOnly />)}</>;
export const Money = ({ v }: { v: number }) => <span className="tabular-nums whitespace-nowrap">{formatMoney(v)}</span>;

const good = ["paid", "confirmed", "completed", "published", "delivered", "fulfilled", "received", "matched", "resolved", "done", "sent", "approved", "captured"], bad = ["on_hold", "failed", "exception", "lost"], warn = ["pending_payment", "requested", "submitted", "pending_confirmation", "open", "partial", "unpaid", "partially_received"];
export function Badge({ s }: { s: string }) {
  const [c, i] = good.includes(s) ? ["text-success border-success", "✓"] : bad.includes(s) ? ["text-error border-error", "!"] : warn.includes(s) ? ["text-warning border-warning", "•"] : ["text-dark border-medium", "–"];
  return <span className={`inline-block whitespace-nowrap rounded border px-2 text-[0.85em] font-bold ${c}`}><span aria-hidden>{i} </span>{s.replaceAll("_", " ")}</span>;
}
export function Table({ head, rows, empty = "Nothing here yet", caption }: { head: string[]; rows: React.ReactNode[][]; empty?: string; caption?: string }) {
  if (!rows.length) return <p className="rounded-lg bg-lightest p-4 text-dark">{empty}</p>;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption ?? head[0]}>
      <table className="w-full text-left">
        <thead><tr>{head.map((h, i) => <th key={i} scope="col" className="border-b-2 border-light py-2 pr-4 align-bottom font-bold text-dark">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-light">{r.map((c, j) => <td key={j} className="py-3 pr-4 align-top">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
/** White sheet for the shop's text and account pages. */
export const Sheet = ({ children, className = "max-w-4xl" }: { children: React.ReactNode; className?: string }) => <div className={`mx-auto rounded-3xl bg-white p-6 sm:p-10 ${className}`}>{children}</div>;
export const Section = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="mt-10"><h2 className="mb-4">{title}</h2>{children}</section>;
export const Reveal = ({ label, children }: { label: string; children: React.ReactNode }) => <details className="my-2"><summary className="cursor-pointer py-2 font-bold text-primary underline underline-offset-2">{label}</summary><div className="mt-3 max-w-xl rounded-xl border border-light p-5">{children}</div></details>;
export const Timeline = ({ events }: { events: { id: string; message: string; when: string; who?: string }[] }) => <ol className="space-y-3 border-l-2 border-light pl-5">{events.map((e) => <li key={e.id}><span className="block">{e.message}</span><span className="text-dark text-[0.9em]">{e.when}{e.who ? `, ${e.who}` : ""}</span></li>)}</ol>;
export const Back = ({ href, children }: { href: string; children: string }) => <Link href={href}>← {children}</Link>;
export function Pager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages < 2) return null;
  return <nav aria-label="Pages" className="mt-8 flex items-center gap-4">{page > 1 && <Link className="btn-2" href={href(page - 1)}>Previous page</Link>}<span>Page {page} of {pages}</span>{page < pages && <Link className="btn-2" href={href(page + 1)}>Next page</Link>}</nav>;
}
export const AddressFields = ({ a, email }: { a?: Partial<Record<string, string>>; email?: string }) => <>
  {email !== undefined && <Field label="Email" name="email" type="email" autoComplete="email" defaultValue={email} hint="For your order confirmation and delivery updates" />}
  <Field label="Full name" name="name" autoComplete="name" defaultValue={a?.name} />
  <Field label="Phone" name="phone" type="tel" autoComplete="tel" defaultValue={a?.phone} hint="In case the courier needs to reach you" className="max-w-xs" />
  <Field label="Address" name="line1" autoComplete="address-line1" defaultValue={a?.line1} />
  <Field label="Apartment or unit" name="line2" autoComplete="address-line2" defaultValue={a?.line2} required={false} />
  <Field label="City" name="city" autoComplete="address-level2" defaultValue={a?.city} />
  <Field label="State or region" name="region" autoComplete="address-level1" defaultValue={a?.region} required={false} />
  <Field label="Postcode" name="postcode" autoComplete="postal-code" defaultValue={a?.postcode} className="max-w-40" />
</>;
