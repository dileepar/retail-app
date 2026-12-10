import { config } from "./config";

/** A business rule said no. The message is safe to show to the person using the app. */
export class DomainError extends Error {}
export const fail = (message: string): never => { throw new DomainError(message); };

const digits = new Intl.NumberFormat(config.locale, { style: "currency", currency: config.currency }).resolvedOptions().maximumFractionDigits ?? 2;
export const minorFactor = 10 ** digits;
export const formatMoney = (minor: number) => new Intl.NumberFormat(config.locale, { style: "currency", currency: config.currency }).format(minor / minorFactor);
/** Shelf price: whole amounts drop the ".00". */
export const formatPrice = (minor: number) => new Intl.NumberFormat(config.locale, { style: "currency", currency: config.currency, trailingZeroDisplay: "stripIfInteger" }).format(minor / minorFactor);
export const toInput = (minor: number) => (minor / minorFactor).toFixed(digits);
/** "12.50" -> 1250. Parses text directly so no float rounding can occur. */
export function parseMoney(text: string): number {
  const m = text.trim().match(/^(\d{1,9})(?:\.(\d+))?$/);
  if (!m || (m[2]?.length ?? 0) > digits) return fail(`“${text}” is not a valid amount. Use a number like 12.50`);
  return Number(m[1]) * minorFactor + Number((m[2] ?? "").padEnd(digits, "0") || 0);
}
export const formatDate = (d: Date | string) => new Intl.DateTimeFormat(config.locale, { dateStyle: "medium" }).format(new Date(d));
export const formatDateTime = (d: Date | string) => new Intl.DateTimeFormat(config.locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(d));
export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** RFC 4180 style CSV parser: quoted cells, escaped quotes, embedded newlines. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  const head = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  return rows.filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}
/** Quotes cells and defuses spreadsheet formulas in text. */
export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map((c) => {
  let s = String(c); if (typeof c === "string" && /^[=+\-@\t]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}).join(",")).join("\n") + "\n";
