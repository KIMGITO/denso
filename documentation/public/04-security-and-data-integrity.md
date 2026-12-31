# Security and data integrity

Release v1.33.0 · Updated 2026-12-31 · A description of the design from the code. It is not an audit or a certification.

## Principles

| Principle | How the code applies it |
|---|---|
| The server decides | Permissions the app checks are also enforced by the database (`has_permission`) or the edge function |
| Plans lock modules | A module a plan does not include is refused by the database, not only hidden |
| No keys on devices | Provider keys live in server secrets |
| Sales are kept | A sale is voided or refunded. The audit trail rejects edits and deletes |
| Money is traceable | Every movement is a row; the person paid is recorded by name even without an account |

## Sign-in and sessions

- Email and password through Supabase Auth. The project configuration sets a minimum password length of 8.
- Staff can also sign in with Google (not yet in a release). The `staff-auth` function checks Google's ID
  token itself (signature, issuer, client, expiry, a one-time value and a verified email) instead of
  Supabase's Google provider. Google is asked for name and email only. An existing account that was never
  verified has its password removed when its owner signs in with Google, so an account made by someone
  else with that email can't be kept. On the desktop app the code from Google is swapped for the token
  on the server, so no Google secret is in the app.
- A phone number belongs to one staff account: a sign-up with a taken phone is refused and nothing is saved.
- **Two-step sign-in (MFA) is switched off** in `supabase/config.toml` (`enroll_enabled = false`). It is not offered.
- Verification and reset codes are produced and checked by the `auth-otp` function, not by the browser.
- Signing out is enforced on the server: every request passes through `check_request_session`
  (`pgrst.db_pre_request`), which refuses a token whose session was signed out.
- A staff session unused for 12 hours is signed out by the app, and the same database check refuses it
  (`20261231043_idle_sessions.sql`; not yet in a release). This stops forgotten sessions; it does not stop
  someone who has stolen a session and deliberately keeps it active.
- Online payments by a signed-in shopper need a sign-in under 60 seconds old, checked by the payment functions
  (`shared/freshSignIn.ts`; not yet in a release). Guest checkout has no sign-in to confirm.
- Order status links carry a long random token. Looking an order up by number also needs its phone number and is
  rate limited per network and in total (`20261231044_guest_orders_tracking.sql`; not yet in a release). Guest logins with
  no order are removed after a day.
- Shoppers sign in per company through `shop-auth`. Each (company, email) is a separate login, so one
  email can have different passwords at different companies.

## Tenant isolation

Row-level security separates companies. Test `supabase/tests/website/tenants_test.sh` creates five
fictional businesses, each with its own owner, and checks, for example, that an owner cannot read
another business's website addresses, cannot write them directly, and cannot open another business's
website editor. Other suites cover permissions, sales, payments and records.

## Money integrity

- `acc_post_source` posts every money record as a balanced journal entry.
- The account balance, the books and the screen figures read the same record.
- M-Pesa, Airtel and bank sales need the payment code, and that code cannot be changed afterwards.
- An M-Pesa or Airtel code is kept only when the money arrived, a manager approved it, or the till was
  offline (managers are told). Approvals are for one code and amount, used once (not yet in a release).
- A saved sale's method, totals and items can't be changed and the sale can't be removed through the app
  or its API. A wrong sale is corrected with a refund or an edit, which are recorded (not yet in a release).
- Provider callbacks are stored before they are processed, and a scheduled job re-checks prompts that
  did not finish.
- An offline sale carries a unique reference so a retry cannot duplicate it.
- Stock counts, customer balances, payments, stock history and customer ledger rows can't be written
  straight into their tables through the app's API, and no line can be added to a saved sale. They change
  only through the functions that also move the money balance and the books (`fn_guard_direct_books_write`).
  A cost change, and stock bought or sent back at a price other than its cost, post the change in stock
  value to the books (not yet in a release).

## Audit and retention

- The audit trail records changes to records, staff roles and role permissions with the person and the time. PINs are
  never written to it (`fn_audit_row_change`, migration `20261231041`, not in a release yet).
- The audit trail rejects edits and deletes (`fn_audit_logs_append_only`). Only the retention job may
  remove entries, and only those older than 7 years.
- The daily retention job (`run_data_retention`) removes: notifications older than 1 year, customer
  messages older than 2 years, crash reports older than 90 days, backup history logs older than
  1 year, and audit entries older than 7 years. It does not delete sales or money records.
- A customer can be erased on request (`erase_customer`, needs the `customers.erase` permission). Personal
  details are removed and sales stay under "Erased customer". It is refused while the customer owes
  money or holds wallet money.
- A customer's own data can be exported on request (`customer_data_export`, needs `customers.export`), and a
  company can download all its records and files (`request_company_export`, needs `export.data`). Both leave out
  passwords, PINs and provider keys, and both are logged. Not in a release yet.
- Logged changes to records people edit (products, customers, suppliers, categories and a few more) can be undone
  by someone who may edit them (`undo_audit_change`). Sales, payments, purchases and stock cannot. Not in a release yet.
- The same kinds of records can be loaded back from a company's own full export (`restore_from_export`). It needs
  the export permission and the edit permission for that kind in each branch, skips rows of other branches or
  companies, changes only the columns in the file and never brings back sales, payments, stock, debts, points or
  logins. Each change is logged and can be undone. Not in a release yet.

## Operations

| Control | What exists |
|---|---|
| Secret scanning | `security.yml` |
| Database checks | `db-checks.yml`, `scripts/check-live-grants.sh`, `scripts/check-migrations.mjs` |
| Health | `ops-alert` answers a health check for uptime monitors and sends problems to the operator on Telegram |
| Backups | `backup-runner/` produces `age`-encrypted archives for Cloudflare R2, for the production and the test database separately (own credentials and storage for each). A weekly restore test loads the newest daily backup into a throw-away database and compares the row count of every table. A workflow for a second copy in repository artifacts exists but is switched off |
| Rollback | `rollback-web.yml` for the web app and website. The database is recovered by restore |
| Maintenance | A read-only window is enforced by the database on every business table (`fn_guard_maintenance`), not only by the app. Payment callbacks keep being recorded. Users are told at least 24 hours ahead. Not in a release yet |
| Company deletion | A company is suspended for 14 days, then purged by a nightly job. Danger actions in the console wait 3 minutes and can be cancelled |

## Privacy

- Personal data held to run the business: names, phone numbers, emails, delivery details, purchases.
- AI features read data with the signed-in person's own access. A company can switch AI on or off per use.
- The Terms, Privacy Policy and Licence shipped with the product are the legal authority. This
  document does not restate them.
- The Terms of Use and Privacy Policy can be read in the app (About this app) with their version.
  When the Terms change, each device must accept the new version before the app opens.

## Reporting a vulnerability

Email codensons@gmail.com with the subject "Security". Please give details and wait for a reply
before publishing anything.

## Limits of this document

- No third-party penetration test is claimed.
- That backups are running and that a restore drill has passed cannot be shown from the code.
- Integrations with payment and tax providers depend on each deployment's credentials and approvals.
