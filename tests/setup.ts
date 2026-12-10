// Tests always run against a throwaway database, never the real one.
import postgres from "postgres";
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point to a database ending in _test");
const admin = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
const name = new URL(url).pathname.slice(1);
await admin.unsafe(`drop database if exists "${name}" with (force)`);
await admin.unsafe(`create database "${name}"`);
await admin.end();
console.log = () => {};
Object.assign(process.env, { DATABASE_URL: url, ALLOW_SANDBOX_PAYMENTS: "true", WEBHOOK_SECRET: "test", REVIEW_THRESHOLD: "50000", REFUND_DUAL_APPROVAL: "10000", SMTP_URL: "", STORE_CURRENCY: "USD", STORE_LOCALE: "en-US" });
const { migrate } = await import("drizzle-orm/postgres-js/migrator");
const { db } = await import("@/db");
await migrate(db, { migrationsFolder: "./drizzle" });
