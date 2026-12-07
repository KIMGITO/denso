# Architecture

Version 1.15.0 · For developers and technical reviewers

## Overview

Several front ends sit on one database. All business rules that matter are enforced in the database
and in server functions, never only in the interface.

```
 Staff app (React)  ──┐                    ┌── Payment providers (M-Pesa, Airtel, Paystack, KRA eTIMS)
 Windows / Linux      │                    │
 (Tauri 2 shell)      ├─► Supabase ────────┼── Email provider (reports and inbound mail come back)
 Android (Capacitor)  │   PostgreSQL 17    │
 Web (same build)     │   Row-level        ├── AI providers (only through edge functions)
                      │   security         │
 Customer website ────┘   Auth, Storage    └── Operator alerts (Telegram)
 (React, prerendered)     Edge functions (Deno)
                          Scheduled jobs (pg_cron)
```

## Components

| Component | Notes |
|---|---|
| Staff app | One React codebase. Desktop and Android wrap the same build |
| Customer website | Separate React build, prerendered so search engines can read it |
| Database | PostgreSQL 17 on Supabase; about 95 tables; 42 forward-only migration files |
| Edge functions | About 33 Deno functions: payments, callbacks, email, AI, authentication codes, alerts |
| Scheduled jobs | `pg_cron`: email delivery, payment checks, reminders, backups, retention, health watchdog |
| Hosting | Cloudflare Workers, blue-green deploys with one-step rollback |
| Backups | Encrypted, taken by a separate runner and stored off the main server; restore drills are scheduled |

## Design decisions

| Decision | Reason |
|---|---|
| Permissions checked in the database (`has_permission`) as well as the UI | The UI can be bypassed; the database cannot |
| Edge functions check a permission, never a role name | Roles are editable per company, so a role name proves nothing |
| One record per money movement, posted to the books by a single function (`acc_post_source`) | The books and screen figures cannot drift apart |
| Money is `numeric(14,2)`, quantities `numeric(p,1)`, rounded by shared helpers | No floating-point surprises; one rounding rule everywhere |
| Soft delete and void instead of delete | Reverses balances and books while keeping the history |
| Secrets live only on the server | The apps never hold a key |
| External callbacks are stored before they are processed | A crash cannot lose a payment notification |
| Migrations apply forward only | Recovery is by restore, which is rehearsed |
| Test first, then promote | Every release goes to a separate test environment before live |

## Data and tenancy

Every table holding business data is scoped by company and branch, with row-level security. A new
table must ship with a policy and a grant; automated checks fail the build if the grant is missing.
Soft-deleted rows are hidden by policy.

## Money model

```
  sale / refund / debt payment / top-up / expense / rider pay / supplier payment / transfer ...
                                 |
                         one record (a row)
              /                  |                    \
     account balance      books (balanced          figures on screen
     (money_assets)       double-entry journal)    (Home, Finance, shift report)
```

A feature that moves money is not complete until a database test shows debits equal credits and
the account balance moved by exactly the same amount.

## Offline

A sales-only queue on the device sends sales when the connection returns. A reference ID per sale lets
the server refuse duplicates. Credit and other money movements are not queued, because they need the
server's checks.

## Payments

Payment providers call back to edge functions that cannot carry a user session, so each callback is
authorised by a secret or signature. Callbacks are stored first, then processed. Late or duplicate
callbacks are matched against existing records so a payment is counted once. A scheduled job
re-checks prompts that never finished.

## AI

AI is called only from edge functions. Data given to the model is read with the signed-in person's own
access. Figures are calculated in code and the model explains them. Use is counted per company against a daily cap.

## Release pipeline

1. Work is shipped to a `test` branch. CI builds a test version, applies migrations and deploys functions to a **separate test project**, never to live.
2. The change is tried in the test app.
3. A promote step moves `main` to exactly the tested commit and asks for typed confirmation.
4. CI rebuilds with live settings, applies migrations, deploys functions and web, and publishes installers.
5. Running apps update themselves from a release manifest.

Version numbers come from commit messages (`feat:` minor, `fix:` patch).

## Testing

| Layer | Tooling |
|---|---|
| App | TypeScript strict mode (`npm run lint`), unit tests (`npm test`) |
| Database | Shell-driven suites against a throwaway database, grouped by area: sales, payments, permissions, records, email, promotions, numbers, search, website and more |
| Gates in CI | Secret scanning, migration checks, live-grant checks, security checks |

## Run it locally

Needs Node.js 22, the Supabase CLI and Docker.

```bash
npm install
cp .env.example .env     # set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev              # staff app
npm run website:dev      # customer website
```

Running it in production needs a licence and your own provider accounts. See the [FAQ](05-faq.md).
