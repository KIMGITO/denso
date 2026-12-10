# Backups, maintenance windows, data export and shop restore: design

Date: 2026-12-10. Status: design, awaiting owner approval. Nothing here is built unless it says so.

## Why

Denso is a paid multi-business service. The owner wants to be able to say, and prove, four things:
the data is backed up; planned work never surprises a shop; a shop can take all its data away; and a
mistake in one shop can be undone without touching the others. All four drivers apply at once: fear of
losing live data, upcoming upgrades (the Supabase Pro move), customers asking before they pay, and
shops making mistakes.

## Goals

1. Live is backed up every hour and the backup is proven restorable.
2. The platform admin can schedule a maintenance window for the whole platform or for one company.
   Everyone affected is warned at least 24 hours ahead, sees a clear notice during it, and nothing
   fails with a raw error.
3. A shop owner can download all of their company's data, at any time, and is offered it before the
   company is purged.
4. Staff can export one customer's own data (Data Protection Act request).
5. An owner can bring back a wrongly changed or deleted record from its history; for anything the
   history can't cover, the platform admin restores chosen rows from a backup.

## Non-goals

- Point-in-time recovery or Supabase paid backups (comes with the Pro move, separate decision).
- Owners browsing or opening backups themselves (would put the backup key online).
- Rolling a whole shop back to a past time. Not wanted now; stage 4B can do it by picking all rows,
  but it is not offered as a button.
- Keeping sales going during maintenance. The owner chose read-only: no sales, not even offline-queued ones.

## Anti-goals (would count as failure even if it "works")

- A payment (M-Pesa, Airtel, Paystack callback) lost or refused because of maintenance.
- A window that only the app enforces, so a direct API call can still write.
- Users seeing "error 55000" or a blank screen instead of a notice with an end time.
- A restore or export figure that doesn't match the books (money rules in CLAUDE.md).
- The backup decryption key stored anywhere online.

## Constraints

- Budget KSh 0 until the Supabase Pro move ([BACKUP_AND_RESTORE_RUNBOOK.md](../../BACKUP_AND_RESTORE_RUNBOOK.md) section 11).
- Every permission and limit is enforced in the database (permission rules, CLAUDE.md).
- Money rules: payments are always recorded; money records are undone only by remove and record again.
- Shared components only (component rule); every change updates its documents and PDFs (documentation rule).
- Test DB first; live only through `scripts/db-push.sh` and the release pipeline.

## What exists today (checked 2026-12-10)

| Part | State |
|---|---|
| Hourly backups to R2, runner, Worker trigger, Console > Backups, restore tool, runbook | Built 2026-12-06, **never run**. 16 setup steps open in [TO_FINISH.md](../../TO_FINISH.md) ("Database backups: new design built"). Live has no running backup. |
| Maintenance | `backup_settings.maintenance` flag + `backup_maintenance_set()` + `app_maintenance()` and one trigger refusing inserts on `transactions` only (`20261231010_database_backups.sql`). Set only by `scripts/db-backup.sh maintenance on/off`. The app and website never read it. |
| Data export | `src/services/dataExport.ts`, `DataExportPanel` in Settings: one Excel workbook for a chosen period, built in the browser. No files, no CSV, no all-time export, nothing before purge. |
| Change history | `fn_audit_row_change` writes `audit_logs.details.changes` with `{field: {from, to}}` on 6 tables: products, suppliers, purchases, business_assets, storage_files, credit_notes. Append-only. |
| Company purge | `platform_archive_company` suspends 14 days, then `fn_purge_company` deletes (`20261227001`). Emails each step via `fn_email_company`. |
| Email | Resend outbox (`20261223001_email_system.sql`), templates in `supabase/functions/shared/email/templates/`. |

## Approaches considered

**Where the maintenance status lives**
- A. Database only. Simple; but when Supabase itself is down the app can't read it and users get errors.
- **B. Database is the rule, Cloudflare holds a copy (chosen).** The DB decides and enforces. Each change is
  pushed to a small public status file on Cloudflare that the app and website read first. The same file
  can carry unplanned-outage notices. KSh 0.
- C. Hosted status page service. Off-brand, users go elsewhere, paid for own domain.

**How read-only is enforced**
- **Database guard trigger on every business table (chosen).** One function, attached by a loop in the
  migration; `scripts/check-migrations.mjs` fails a migration that adds a business table without it.
- Rewriting RLS policies: hundreds of edits, fragile. Dropped.
- App only: breaks the permission rule. Dropped.

**Getting one shop's records back**
- **A. "Bring back this version" from the change history, done by the owner (chosen), with
  B. backup-based row restore done by the platform admin as the fallback (chosen).**
- C. Owners browse backups in the app: needs the key online. Dropped.

**Full export format**
- **ZIP of Excel summary + one CSV per record type (all time) + the company's files (chosen).**
- Excel only, all time; or Excel + CSV without files. Rejected by owner.

## Design

### Stage 1. Switch on the backups (no new design)

Run the existing 16 steps in TO_FINISH.md, test project first. Most are **You:** steps (R2 bucket and
tokens, runner repo and secrets, Worker secret, age key). Done when Telegram shows "Backup OK" hourly,
Console > Backups is green, and step 15 (rehearsed rollback on test) ends "Restore finished".
Then restore the encryption/retention sentence in TERMS.md and PRIVACY.md (TO_FINISH item 7 at line ~202).

### Stage 2. Maintenance windows

**Data**
- New table `maintenance_windows`: id, scope (`platform` | `company`), tenant_id (null for platform),
  kind (`planned` | `emergency` | `restore`), reason (shown to users), starts_at, expected_end_at,
  started_at, ended_at, created_by, cancelled_at, emergency_reason (required when notice < 24 h).
- `backup_settings.maintenance` is replaced by "an active window exists". `app_maintenance()` and
  `backup_maintenance_set()` stay as wrappers so the restore tool keeps working
  (`backup_maintenance_set(true)` opens a `restore` window on platform scope).
- `fn_maintenance_state(p_tenant uuid)` returns `{mode: 'open'|'read_only'|'closed', reason, until, scope}`.
  `restore` windows are `closed`; `planned` and `emergency` are `read_only`.

**Who can do it**
- Platform admin only (`is_platform_admin()`), checked in every RPC
  (`platform_maintenance_schedule / start / extend / end / cancel`). Console > **Maintenance** screen.
- Rule: a planned window must start at least 24 h after it is scheduled. Shorter notice = `emergency`,
  needs a typed reason, and still sends every message immediately.
- Start is automatic at `starts_at` (cron each minute) or by the admin. End is by the admin only.
  If `expected_end_at` passes, the notice changes to "Taking longer than planned" and Telegram rings the admin
  every 15 min. Extending moves the time shown to users and sends no new email.

**Platform Console is never blocked** (owner, 2026-12-10)
- The Console lives inside the main app. Platform admins (`is_platform_admin()`) are exempt from the guard,
  the read-only bar and the closed screen, on every scope, so they can run, extend and end the window and fix
  data during it. They see a slim bar "Maintenance is on for <scope>. You can still work." instead.
- Their writes during a window are logged in `audit_logs` as usual (the trigger runs for them too).
- Platform sign-in and the Console's own tables (`maintenance_windows`, `backup_*`, `tenants`, platform
  payments) are never guarded, so a sign-in or Console action can't be refused during maintenance.

**Enforcement (database)**
- `fn_guard_maintenance()` BEFORE INSERT/UPDATE/DELETE row trigger on every public table with a `business_id`
  column, plus `businesses` (via its `tenant_id`). Fast path: no active window = return at once.
- **Read-only** (planned, emergency) refuses writes made by people: any request with a signed-in user or
  the `anon`/`authenticated` role. **Server work keeps running**: payment callbacks (M-Pesa, Airtel, card),
  scheduled jobs and emails run as the service role or postgres and go through, so no payment is held
  back. Edge functions that act for a shopper (`customer-checkout`) check the state themselves and refuse.
- **Closed** (restore) refuses every write to that company, server work included. M-Pesa callbacks still
  land in `daraja_callbacks` (exempt) and its existing retry processes them after the window; Paystack
  retries a refused webhook itself.
- Refusal: ERRCODE `55000`, message `MAINTENANCE|<until ISO>|<reason>`.
- Exempt tables: `daraja_callbacks`, `audit_logs`, `email_*`, `crash_reports`, `problem_reports`,
  `maintenance_windows`, `backup_*`, and every platform table without `business_id`.
- Restore tool sessions set `isms.maintenance_bypass = on`; nothing else may set it (checked like `isms.company_purge`).
- `check-migrations.mjs`: a new table with `business_id`/`tenant_id` and no guard trigger fails the check.
- `supabase/tests/`: a test per mode that a write is refused, a read works, and a stored callback is processed after.

**Status copy on Cloudflare**
- Every window change calls an edge function that writes `status.json` to a Cloudflare KV-backed route on the
  existing web Worker (`/status.json`, public, cached 30 s): `{platform: state, companies: {tenant_id: state},
  incident: null | {message, since}}`. Holds no names or private data (tenant ids only).
- The app and website read `/status.json` on start, every 60 s, and when a request fails with a network or 5xx
  error. If it says an incident or maintenance, they show the notice instead of errors. If the file itself
  can't be reached they fall back to the existing offline handling.
- Unplanned outages: the ops watchdog / uptime alert path sets `incident` (admin can also set it by hand from
  Console, or by `scripts/db-backup.sh incident "<message>"` when the DB is down). Cleared by the admin.

**What users see**
- From scheduling until start: a banner on every screen of the app (dismissible per day, comes back 1 h before):
  "Planned maintenance Sat 14 Dec, 22:00 to 23:30. The app will be read-only."
- During read-only: a top bar "Read-only until 23:30: <reason>". Every save, delete and pay button is disabled
  with that text; any refused write shows the same text, never the raw error. The offline sales outbox does **not**
  queue sales during a window (owner chose read-only); unsent items wait until the window ends.
- During closed (restore): a full-screen notice with the expected end time, no data shown.
- Customer website during a window: products show, cart and checkout say "Ordering is paused until 23:30".
  Before the window, a slim notice on the site from 24 h ahead.
- After the end: banner "We're back" for 1 hour.

**Emails** (through the existing outbox, new templates in `shared/email/templates/`)
- To owners **and all staff with an email**, of the companies in scope: when scheduled, 1 h before, and when it
  ends ("We're back"). Emergency: one email at start and one at end. Cancelled: one email.
- Website customers are not emailed; they see the site notice.
- Extending a window does not email; the shown time updates.

### Stage 3. Data export

**Full company export (owner)**
- Owner (existing permission `export.data`) presses Settings > Export data > **Everything**. A server job
  (edge function `export-company`, queued in a new `data_exports` table) builds one ZIP:
  - `summary.xlsx`: the existing workbook format, all time (reuse the sheet layout in `dataExport.ts`).
  - `csv/<record type>.csv`: one file per record type, all time, UTF-8, ISO dates, money with 2 decimals,
    quantities 1 decimal, ids kept so rows can be joined. Money figures come from the same rows and the books.
  - `files/`: the company's pictures and business files from Storage.
  - `README.txt`: what each file is, export time, row counts per file.
- ZIP goes to a private Storage bucket; the owner gets an email and an in-app link valid 7 days; deleted after.
- One export at a time per company; limit 3 per day. Every export is in `audit_logs`.
- The period Excel export stays as it is.

**Before purge**
- When a company is archived (`platform_archive_company`), a full export is built automatically, and the
  deletion-scheduled and reminder emails carry its link. The link stays valid until the purge.

**Customer's own data**
- On a customer's page, staff with customer permission press **Export this customer's data**: a ZIP with a
  readable PDF and CSVs of profile, purchases, debts and payments, invoices, points, messages sent.
  Logged in `audit_logs`. Sits next to the existing erase customer action.

### Stage 4. Bringing records back

**4A. Bring back from history (owner, self-serve)**
- Extend `fn_audit_row_change` to customers, categories, employees, branch settings, price lists,
  promotions, and the other non-money tables listed by the builder (rule: anything a person edits by hand
  and that moves no money or stock).
- Store the full old row on UPDATE and DELETE (`details.before`), not only changed fields, so any version can
  be rebuilt. Size limit per entry; large blob fields (pictures) are referenced, not copied.
- Every record that has history gets a **History** view (shared component): who changed what and when, with
  **Bring back this version** on each entry and **Bring back** on deleted records.
- Bringing back runs a server function `restore_record_version(table, id, audit_id)` that checks the same
  permission as editing that record, writes through the normal path (so triggers, books and checks run),
  and is itself logged.
- Excluded: sales, payments, expenses, stock movements, books, debts, points. These show history but no
  bring-back button; the screen says "Remove and record again" (money rules).

**4B. Restore chosen rows from a backup (platform admin)**
- Shop asks; admin requests in Console > Backups > **Restore for one company** (company, backup time, reason).
- On the admin's computer: `scripts/db-backup.sh restore-company <tenant> <backup>` opens the backup in the
  private local copy, opens a `restore` window for that company only (closed), lists rows of that company
  that differ from live, grouped by record type, and the admin ticks which to bring back.
- The tool writes the chosen rows into live in foreign-key order, with `isms.maintenance_bypass`, skipping money
  rows (it lists them for "remove and record again" instead), then runs the books check for that company
  (debits = credits, money balances unchanged unless intended), ends the window, and logs every row restored.
- The owner is emailed what was brought back.

## Decided by the owner

- Order: stage 1, 2, 3, 4.
- Read-only during maintenance (no offline sales).
- Two levels: platform and one company.
- Notice: 24 h minimum, emergencies allowed with a reason.
- Told: owners and all staff by email, banner in the app, notice on the website.
- Status: database + Cloudflare copy. Enforcement: database guard on every table.
- Export: ZIP of Excel + CSV + files; also customer own-data export.
- Shop restore: specific records, from history (owner) with backup-based fallback (admin).

## My calls (please check)

1. **Per-company, not per-branch** maintenance and restore. A restore usually touches shared things
   (customers, products) across branches.
2. **Restore windows are fully closed**, planned/emergency are read-only, so nobody reads data mid-replace.
3. **End is manual**; overrun shows "taking longer" and rings you every 15 min.
4. **Read-only stops people, not server work**: payment callbacks and scheduled jobs keep running during
   planned windows; only restore windows stop them (callbacks then retry from the inbox).
5. Export link valid 7 days, 3 exports per day per company, built on the server (not in the browser) so it
   works for large shops and can include files.
6. Maintenance is platform-admin only (`is_platform_admin()`, like the rest of the Console). The full export reuses the existing `export.data` permission.
7. History stores the full old row so any version can be rebuilt.
8. Website customers are not emailed about windows.

## Left to the builder

- The exact list of tables getting the guard and the history trigger (generated from columns, reviewed).
- Statement-level vs row-level guard per table, for speed.
- Layout of the Console Maintenance screen, banners and notices (shared components, short text).
- KV binding name and cache headers for `/status.json`.
- CSV column names and which record types become separate files.
- Edge function vs database job for the ZIP build, given Supabase function time limits (chunk if needed).

## Open risks

- Supabase edge function time and memory limits for very large exports: may need chunked parts.
- Status file staleness: up to 30 s cache plus 60 s poll; the database guard is what really protects data.
- Full-row history grows `audit_logs`; retention is already 7 years for money and audit. Check size after a month.
