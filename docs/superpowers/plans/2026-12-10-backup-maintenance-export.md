# Maintenance windows, full export, bring-back Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Platform/company maintenance windows (read-only or closed) with notices and emails, a full company
export ZIP, a customer data export, and bringing records back from history or from a backup.

**Architecture:** The database is the rule (`maintenance_windows`, a guard trigger on every business table);
a Cloudflare KV copy (`/status.json` on the website Worker) lets the app and website show the notice even
when Supabase is down. Exports are built by an edge function into a private bucket. Bring-back re-applies an
old row version from `audit_logs` through a checked RPC.

**Tech Stack:** Postgres (Supabase), Deno edge functions, React + Vite app, Cloudflare Worker (website).

**Spec:** [docs/superpowers/specs/2026-12-10-backup-maintenance-export-design.md](../specs/2026-12-10-backup-maintenance-export-design.md)

## Global Constraints

- Money 2 decimals via `src/utils/money.ts`; quantities 1 decimal (CLAUDE.md number rules).
- Every limit enforced in the database; new tables with policies get GRANTs (permission rules).
- Shared components only (`SearchableDropdown`, `NumberInput`, `Input`, `Switch`, `Checkbox`, `Segmented`).
- Platform admins (`is_platform_admin()`) are never blocked by maintenance.
- Planned windows: start >= 24 h after scheduling; shorter = `emergency` with a typed reason.
- Refusal error: ERRCODE `55000`, message `MAINTENANCE|<until ISO>|<reason>`.
- Money and stock records are never brought back from history ("remove and record again").
- Every changed document updated in the same change, PDFs rebuilt (documentation rule).

## Review Focus

- A table added later with `business_id` and no guard: the maintenance test lists every such table and fails.
- A payment callback during a read-only window: must still be recorded (server role passes) — test.
- A platform admin writing during a closed window: must pass — test.
- A window that is scheduled then cancelled before start: no refusal, a cancel email — test.
- status.json unreachable (KV not bound yet): app falls back to the DB state, never shows a false notice.

---

### Task 1: Maintenance windows in the database

**Files:** Create `supabase/migrations/20261231026_maintenance_windows.sql`; Test `supabase/tests/maintenance/maintenance_test.sh`

**Produces:**
- table `maintenance_windows(id, scope 'platform'|'company', tenant_id, kind 'planned'|'emergency'|'restore', reason, starts_at, expected_end_at, started_at, ended_at, cancelled_at, created_by, notified jsonb)`
- `fn_maintenance_mode(p_tenant uuid) -> text` ('open'|'read_only'|'closed'), `maintenance_state(p_business uuid default null) -> jsonb {mode, reason, until, scope, kind, upcoming}` (anon+authenticated)
- `fn_guard_maintenance()` trigger attached to every public table with `business_id` (except exempt list) and `businesses`
- RPCs (platform admin): `platform_maintenance_schedule(p_scope, p_tenant, p_starts_at, p_minutes, p_reason, p_emergency_reason)`, `platform_maintenance_start(p_id)`, `platform_maintenance_extend(p_id, p_minutes)`, `platform_maintenance_end(p_id)`, `platform_maintenance_cancel(p_id)`, `platform_maintenance_list()`
- `run_maintenance_jobs()` cron each minute: auto-start, 1 h reminder emails, overrun Telegram every 15 min, status push
- `backup_maintenance_set(bool)` / `app_maintenance()` rewritten on top of windows (restore tool keeps working)

- [ ] Tests: schedule <24 h refused without emergency reason; read-only refuses a cashier insert with `MAINTENANCE|`; server role insert passes in read-only; closed refuses server role; platform admin passes in closed; company scope leaves other company open; cancel before start → no refusal; every business table has the guard (query returns 0 rows); emails queued for owner and staff on schedule; `backup_maintenance_set(true)` opens a restore window.
- [ ] Implement migration; run `C=supabase_db_isms-seedtest DB=mnt_test bash supabase/tests/promotions/rebuild.sh` then the test; all pass.
- [ ] Commit.

### Task 2: Status copy on Cloudflare

**Files:** Modify `website/worker/index.ts`, `website/wrangler*.jsonc`; edge fn `supabase/functions/ops-alert` (action `status`), migration push via pg_net from `run_maintenance_jobs`.

- [ ] GET `/status.json` returns KV value or `{"platform":"open"}` default with `cache-control: max-age=30`; POST `/status.json` with header `x-status-key` equal to secret `STATUS_PUSH_KEY` stores the body. No KV binding = 503 on POST, default on GET.
- [ ] DB pushes `maintenance_status_json()` to the Worker when any window changes (vault `status_push_url`, `status_push_key`; skipped quietly when unset).
- [ ] Commit.

### Task 3: App notices

**Files:** Create `src/services/maintenance.ts`, `src/components/MaintenanceNotice.tsx`; Modify `src/App.tsx`, `src/services/offline/salesOutbox.ts`, the shared error-to-text helper.

- [ ] `useMaintenance(businessId)` polls `maintenance_state` every 60 s and `/status.json` when a request fails; returns `{mode, until, reason, upcoming, adminBypass}`.
- [ ] Banner before a window; read-only bar during; full-screen closed notice; "We're back" for 1 h; platform admins get the slim "You can still work" bar.
- [ ] Errors starting `MAINTENANCE|` show "Read-only until HH:MM: <reason>"; the outbox does not send while not open.
- [ ] `npm run lint` passes. Commit.

### Task 4: Console Maintenance screen

**Files:** Create `src/features/console/ConsoleMaintenance.tsx`; Modify `src/features/PlatformConsoleView.tsx`.

- [ ] Schedule (scope Segmented, company SearchableDropdown, start, minutes NumberInput, reason Input, emergency reason when < 24 h), list with Start / Extend / End / Cancel. `npm run lint`. Commit.

### Task 5: Website pause

**Files:** website checkout component, `supabase/functions/customer-checkout/index.ts`.

- [ ] Website reads `maintenance_state(business)`; notice 24 h before; during a window cart/checkout say "Ordering is paused until HH:MM". customer-checkout refuses with the same text when not open. Commit.

### Task 6: Emails

**Files:** `supabase/functions/shared/email/templates/` new `maintenance.ts` (kinds maintenance_scheduled, maintenance_reminder, maintenance_cancelled, maintenance_ended), registry entry.

- [ ] Render test in `supabase/tests/functions/email_render_test.ts` for each kind. Commit.

### Task 7: Full company export and customer export

**Files:** migration `20261231027_data_exports.sql` (table `data_exports`, `request_company_export(p_business)`, auto-request on `platform_archive_company`); edge fn `supabase/functions/export-company/index.ts`; `src/components/export/DataExportPanel.tsx` (Everything button + list of exports); customer export action in the customer detail.

- [ ] DB test: owner with `export.data` can request; cashier cannot; 3 per day limit; archive creates one.
- [ ] Edge fn builds ZIP (summary.xlsx, csv/*.csv, files/, README.txt) to bucket `data-exports`, marks ready, emails link (7 days). Commit.

### Task 8: Bring back from history

**Files:** migration `20261231028_bring_back.sql` (audit trigger stores `before`, attached to customers, categories, employees, price lists, promotions etc.; `restore_record_version(p_audit_id uuid)`); audit log screen gets **Bring back**.

- [ ] DB test: product price changed then brought back; deleted customer brought back; cashier without edit permission refused; sale row refused. Commit.

### Task 9: Restore one company's records from a backup

**Files:** `scripts/db-backup.sh` command `restore-company <tenant> <backup> [tables...]`.

- [ ] Opens a closed company window, copies chosen non-money tables' rows of that company from the local restored copy into live (upsert by id), runs the books check, ends the window. Dry-run lists counts first. Commit.

### Task 10: Docs, To finish, ship

- [ ] Runbook, user guide, system doc, TO_FINISH; `python3 documentation/tools/generate_reference.py`; both PDF builds.
- [ ] `npm run lint`, `npm test`, `bash scripts/run-db-tests.sh`.
- [ ] Ship to test: merge into `test`, push.
