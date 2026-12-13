# Idle Sign-out Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task.

**Goal:** Staff-app sessions unused for 12 hours are signed out, by the app and refused by the database.

**Architecture:** The app keeps a last-used time and signs out when it is stale. It reports real use to the database, and `session_is_live()` refuses a reported session that has been silent for 12 hours.

**Tech Stack:** React/TypeScript (Tauri, Capacitor, web), Supabase Postgres.

**Spec:** docs/superpowers/specs/2026-12-13-idle-signout-and-pay-confirm-design.md, part 1.

## Global Constraints
- Limit: 12 hours. Sign-out is this device only (`logout`, scope local).
- Message on the sign-in screen: "Signed out after 12 hours unused."
- "Used" = pointerdown, keydown, wheel, touchmove. Heartbeats, realtime, notifications and refreshes don't count.
- Shop website unaffected. Offline sales outbox (`kaykays.offline.sales.v1`) is never cleared.
- Never credit Claude in git. Loading states use `Loader`; no raw HTML controls.

## Review Focus
1. Signing in again after an idle sign-out must not sign out at once (stale stored time). Task 1.
2. App reopened after a night: it must check **before** reporting activity. Task 1.
3. Two tabs: use in one keeps the other signed in. Task 1.
4. Older app versions and shop customers have no row and keep working. Task 2.
5. Server functions answering a stale session must say signed out, not "couldn't check your access". Task 3.

---

### Task 1: App idle check
**Files:** Create `src/services/idleSignOut.ts`, `src/test/idleSignOutTests.ts`. Modify `src/test/runTests.ts`, `src/stores/authStore.ts`, the sign-in screen in `src/app/auth/`.

**Produces:**
- `IDLE_LIMIT_MS = 12 * 60 * 60 * 1000`, `LAST_ACTIVE_KEY = "kkm_last_active_v1"`
- `isIdleExpired(last: number | null, now: number): boolean` (null = not expired)
- `startIdleSignOut(opts: { onExpire: () => void; report: () => void }): () => void` — checks at start, on `visibilitychange` to visible and every 60 s; `report` at most once per 5 minutes, only after real use
- `markActiveNow(): void`, `clearActivity(): void`

- [ ] **Step 1:** Failing tests, registered in `runTests.ts` the way the other suites are:
  - `isIdleExpired(null, t) === false`
  - `isIdleExpired(t - IDLE_LIMIT_MS + 1, t) === false`; `isIdleExpired(t - IDLE_LIMIT_MS - 1, t) === true`
  - stored time 13 h old, `startIdleSignOut` → `onExpire` called once, `report` never
  - stored time 13 h old, `markActiveNow()`, then start → not called
  - another tab's newer stored time (set key directly) → next check does not expire
- [ ] **Step 2:** `npm test` → FAIL (module missing).
- [ ] **Step 3:** Implement. Read the time from localStorage at every check (never cache it), so tabs share it.
- [ ] **Step 4:** Wire in `authStore.ts`: `markActiveNow()` on a successful password or Google sign-in only; start the watcher once a session is restored or created; `onExpire` sets a flag, calls `logout()`; `logout` calls `clearActivity()`. Sign-in screen reads and clears the flag and shows the message.
- [ ] **Step 5:** `npm test` and `npx tsc --noEmit` pass. Commit.

### Task 2: Database refusal
**Files:** Create `supabase/migrations/20261231043_idle_sessions.sql`, `supabase/tests/permissions/idle_session_test.sh`.

**Produces:** RPC `public.touch_session() returns void` (authenticated only).

- [ ] **Step 1:** Failing test (style of `permissions_test.sh`; make an `auth.sessions` row and set `request.jwt.claims` with `role` and `session_id`):
  - no row in `staff_sessions` → `session_is_live()` = t
  - after `touch_session()` → one row, t
  - `last_active_at = now() - interval '11 hours 59 minutes'` → t; `'12 hours 1 minute'` → f
  - stale session: `check_request_session()` raises, so `touch_session` over the API cannot revive it
  - `anon` cannot execute `touch_session`; `authenticated` cannot select or update `staff_sessions`
- [ ] **Step 2:** `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh && C=supabase_db_isms-seedtest bash supabase/tests/permissions/idle_session_test.sh` → FAIL.
- [ ] **Step 3:** Migration: table `public.staff_sessions(session_id uuid primary key references auth.sessions(id) on delete cascade, last_active_at timestamptz not null default now())`, RLS on, no grants; `touch_session()` security definer, upserts the JWT's `session_id`; redefine `session_is_live()` from `20261121001_shop_features.sql` with one added `NOT EXISTS` for a row older than 12 hours. Comment how to reverse.
- [ ] **Step 4:** Rebuild and test → PASS; `permissions_test.sh` still passes. Commit.

### Task 3: App reports use; server functions refuse stale sessions
**Files:** Modify `src/stores/authStore.ts`, `supabase/functions/shared/cors.ts`, staff functions that only call `auth.getUser`. Test: `supabase/functions/shared/cors_test.ts`.

**Consumes:** `startIdleSignOut`, `touch_session`.

- [ ] **Step 1:** Failing test: `requirePermission` whose RPC returns error code `session_revoked` answers 401 `session_revoked` (factor the mapping into `permissionFailure(error: { code?: string }): Response`).
- [ ] **Step 2:** `deno test --allow-env supabase/functions/shared/cors_test.ts` → FAIL.
- [ ] **Step 3:** Implement; `report` calls `supabase.rpc("touch_session")`, ignoring failures (server without the migration, offline).
- [ ] **Step 4:** `grep -L requirePermission $(grep -l "auth.getUser" supabase/functions/*/index.ts)`; for each one staff use, check `session_is_live` with the user's client and return the same 401. Customer functions are left alone.
- [ ] **Step 5:** Tests and `tsc` pass. Commit.

### Task 4: Documents
- [ ] User guide and system document in `documentation/current/` (sign-in section), public user guide: the 12-hour rule, alerts stopping, offline sales kept. Rebuild PDFs (`python3 documentation/tools/build_current_pdf.py`, `build_public_pdf.py`).
- [ ] `docs/TO_FINISH.md`, newest at top: `bash scripts/db-push.sh`, `bash scripts/check-live-grants.sh`, `npm run ship`, try on test (set the row 13 hours back, expect the sign-in screen), `npm run promote`. Commit.
