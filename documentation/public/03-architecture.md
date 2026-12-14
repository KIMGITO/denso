# Architecture

Release v1.26.0 · Updated 2026-12-14 · For developers and technical reviewers

## Overview

Several front ends sit on one database. The rules that matter are enforced in the database and in
server functions, not only in the interface.

```
 Staff app (React)  ──┐                    ┌── Payment providers (M-Pesa, Airtel, Paystack, KRA eTIMS)
 Windows / Linux      │                    │
 (Tauri 2 shell)      ├─► Supabase ────────┼── Email provider (Resend; reports and inbound mail return)
 Android (Capacitor)  │   PostgreSQL 17    │
 Web (same build)     │   Row-level        ├── AI providers (only through edge functions)
                      │   security         │
 Customer website ────┘   Auth, Storage    └── Operator alerts (Telegram)
 (React, prerendered)     Edge functions (Deno)
                          Scheduled jobs (pg_cron)
```

## Components

| Component | Verified from |
|---|---|
| Staff app: one React codebase; desktop and Android wrap it | `src/`, `src-tauri/`, `android/` |
| Customer website: a separate React build | `website/` |
| Database: PostgreSQL 17, about 100 tables (102 distinct names in `CREATE TABLE` statements across 42 migration files) | `supabase/migrations/`, `supabase/config.toml` |
| Edge functions: 33 Deno functions | `supabase/functions/` |
| Scheduled jobs: `pg_cron` | `cron.schedule` calls in the migrations |
| Hosting: Cloudflare Workers; a rollback workflow exists | `wrangler.jsonc`, `.github/workflows/rollback-web.yml` |
| Backups: a runner script, encrypted with `age`, stored in Cloudflare R2, (a daily second copy to repository artifacts exists but is switched off) | `backup-runner/`, `.github/workflows/backup-second-copy.yml` |
| Other Workers | `workers/backup-trigger`, `workers/test-downloads` |

## Design decisions

| Decision | Reason |
|---|---|
| Permissions are checked in the database (`has_permission`) as well as in the app | The app can be bypassed; the database cannot |
| Edge functions check a permission, not a role name | Roles can be changed per company |
| One record per money movement, posted to the books by `acc_post_source` | The books and screen figures cannot drift apart |
| Money is `numeric(14,2)`; shared helpers do the rounding | One rounding rule everywhere |
| Soft delete and void instead of delete | Reverses balance and books and keeps history |
| Secrets live on the server | The apps never hold a provider key |
| Callbacks from payment providers are stored before processing | A crash cannot lose a notification |
| Migrations are applied forward only | Recovery is by restore |
| Releases go to a separate test project first | See the pipeline below |

## Data and tenancy

Tables holding business data are scoped by company and branch and protected by row-level security.
A new table needs a policy and a `GRANT` to `authenticated`; scripts and tests check that the grants
match. Switching branch in the app resets branch-dependent state.

## Money model

```
  sale / refund / debt payment / top-up / expense / rider pay / supplier payment / transfer ...
                                 |
                         one record (a row)
              /                  |                    \
     account balance      books (balanced          figures on screen
     (money_assets)       double-entry journal)    (Home, Finance, shift report)
```

`acc_post_source(type, id)` posts by source type. The types found in the migrations include `sale`,
`refund_payout`, `payment`, `expense`, `rider_pay`, `supplier_bill`, `supplier_payment`, `purchase`,
`stock_adj`, `transfer_out`, `transfer_in` and `referral_reward`. A feature that moves money is
checked on a test database for two things: debits equal credits, and the balance moved by the same amount.

## Offline

`src/services/offline/salesOutbox.ts` queues sales while offline. Each has a `reference_id`, and the
database refuses a second sale with the same one.

## Payments

Provider callbacks come to edge functions without a user session, so each is authorised by a secret
in the URL or a signature. Callbacks are stored first and processed afterwards. A scheduled job
re-checks prompts that never finished.

## AI

AI is called only from edge functions (`chat`, `bi-analyze`, `area-advisor`, `complaints`,
`customer-assistant`; configuration in `ai-config`). Data given to the model is read with the
signed-in person's own access. `bi-analyze` works out its figures in code and the model only
explains them.

## Release pipeline

From `docs/RELEASE_PIPELINE.md`:

1. Work is shipped to a `test` branch. CI builds a test version and deploys to a separate test project.
2. The change is tried in the test app.
3. A promote step moves `main` to exactly the tested commit and asks for typed confirmation.
4. CI rebuilds with live settings, applies migrations, deploys functions and web, and publishes the installers.

Version numbers follow commit messages (`feat:` raises the minor number, `fix:` the patch). Installed
apps update from a release manifest; the desktop updater is set in `src-tauri/tauri.conf.json`.

## Testing

| Layer | What exists |
|---|---|
| Types | TypeScript strict mode, `npm run lint` |
| App tests | `npm test` |
| Database | Shell test suites in `supabase/tests/`: buying, email, functions, marketing, numbers, payments, permissions, promotions, records, regular_orders, saas, sales, search, website |
| CI workflows | `build.yml`, `release-and-deploy.yml`, `deploy-web.yml`, `db-checks.yml`, `security.yml`, `backup-second-copy.yml`, `rollback-web.yml` |

## Run it locally

Needs Node.js 22, the Supabase CLI and Docker.

```bash
npm install
cp .env.example .env     # set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev              # staff app (uses the test database mode)
npm run website:dev      # customer website
```

Running it for a business needs a licence and your own provider accounts. See the [FAQ](05-faq.md).
