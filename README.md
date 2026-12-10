# Retail app

Online shop and staff portal for one retailer. Built from `Retail_Application_Build_Roadmap.docx`.
Next.js 16, Bun, Drizzle, and Postgres 17 in Docker.

## Run it

Needs [Bun](https://bun.sh), Node 20.9+ (Next.js runs on it) and Docker.

    cp .env.example .env     # then set the passwords and WEBHOOK_SECRET
    bun install
    bun run setup            # starts Postgres, creates tables, loads demo data
    bun run dev              # terminal 1: http://localhost:3100
    bun run worker           # terminal 2: emails, refunds, expiry, reconciliation

The worker must be running. Without it, emails and refunds wait in the queue.
Without `SMTP_URL`, emails (including password reset links) are printed in the worker's terminal.

Demo sign-ins, all with password `demo-password`: `admin@`, `merchandiser@`, `warehouse@`, `buyer@`, `support@`, `finance@` and `customer@example.com`.

Other commands: `bun run test`, `bun run typecheck`, `bun run build`, `bun run db:generate` after changing the schema, `bun run db:backup`, `bun run db:restore <file>`.

## Catalogue

`src/db/catalogue.ts` holds the starting products. `bun run db:catalogue` loads it and archives everything else. Unit counts (10 if in stock) and costs (0) are placeholders.

## Where things are

| Path | What it holds |
|---|---|
| `src/modules` | All business rules. Nothing else writes stock, money or order state |
| `src/db/schema.ts` | Tables |
| `src/app/(shop)`, `src/app/staff` | Pages and server actions |
| `src/worker.ts` | Background worker |
| `tests` | Pricing rules and the roadmap's failure scenarios, run on a real throwaway database |

## Business rules chosen, to confirm with the retailer

- Prices exclude tax, tax is rounded per line, and delivery is not taxed. Demo tax is 8%.
- One promotion per order, the best one. Promotions never combine.
- Stock is reserved for 30 minutes at checkout. No backorders.
- Payment after expiry takes stock again if it can, and always goes on hold for staff.
- Orders of 500 or more are held for review. Refunds of 100 or more need a second approver.
- Returns are accepted for 30 days. Cost is moving weighted average.
- Currency, country, and these limits are set in `.env`.

## Before real customers

1. Choose a payment provider and implement `PaymentProvider` in `src/modules/provider.ts`. Set `ALLOW_SANDBOX_PAYMENTS=false`.
2. Set `STAFF_MFA_REQUIRED=true`, HTTPS `APP_URL`, real `SMTP_URL` and fresh secrets. Remove the demo accounts.
3. Put the app behind a proxy that sets `x-forwarded-for` itself, because sign-in limits rely on it.
4. Confirm tax and invoice rules, and schedule `db:backup` somewhere off this machine.
