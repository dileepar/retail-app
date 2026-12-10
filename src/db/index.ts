import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const g = globalThis as unknown as { __sql?: ReturnType<typeof postgres> };
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env");
export const client = (g.__sql ??= postgres(url, { max: 10, onnotice: () => {} }));
export const db = drizzle(client, { schema, casing: "snake_case" });
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Either the pool or an open transaction. */
export type Q = typeof db | Tx;
