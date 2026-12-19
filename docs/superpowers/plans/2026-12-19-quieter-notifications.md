# Quieter Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every notification type has a level (Ring, Sound, Quiet): the owner sets it for the business, each person can lower their own, repeats within 2 minutes and sounds within 30 seconds go silent, and one sale makes one stock alert.

**Architecture:** The database decides the level per person (`fn_notification_level`) and gives `send-fcm` a push plan per recipient; a pure TypeScript function turns that plan into skip / silent / sound. The app reads the same levels for its own on-screen alert and settings screen. Ringing rules (`fn_ringing_alert_target`) are not touched.

**Tech Stack:** Postgres (Supabase migrations, bash psql tests), Deno edge function `send-fcm`, React + Zustand app, tsx test runner (`npm test`), Android Java (notification channel).

**Spec:** `docs/superpowers/specs/2026-12-19-quieter-notifications-design.md`

## Global Constraints

- Levels are exactly `'ring' | 'sound' | 'quiet' | 'off'`. Owner can set only `sound` or `quiet`; a person only `sound`, `quiet` or `off`.
- Ring is decided only by `fn_ringing_alert_target(type, title, direct)`; nothing in this plan can mute, group or delay a ringing alert.
- Grouping window: **2 minutes**, same type, same person. Spacing: **30 seconds** per device.
- A type not in the catalog defaults to `sound`. Locked category `account` can't go below `quiet`.
- Defaults Quiet: Payment Received, Delivery Completed, Stock Transfer, Reorder Suggestion, Sales Summary, Daily Report, Weekly Report, Monthly Report, AI Business Insight, AI Recommendation, AI Risk Alert, Account Activity, System Update. Everything else Sound.
- Permission rule: new table gets RLS + GRANT to `authenticated`; business level RPC checks `settings.update` via `has_permission`. Run `bash scripts/check-live-grants.sh` and `supabase/tests/permissions/permissions_test.sh`.
- Component rule: `Segmented` from `src/components/shared/Choice.tsx`, no hand-made switches.
- UI text short and plain; no sparkles, gradients or tiny caps.
- Commits: never credit Claude (CLAUDE.md commit rule). Branch `test`.
- Migration file: `supabase/migrations/20261231072_notification_levels.sql` (next free number; recheck before creating).

## Review Focus

1. A ringing type (new online order) whose business level row says `quiet` must still ring. Test in Task 1 (`fn_notification_level` returns `ring`) and Task 2 (`planPush` never silences `ring`).
2. A person who switched a category off before this change (`enabled = false`, no `level`) must stay off. Test in Task 1.
3. A rider's own delivery (`Online Store` sent to one user, `direct = true`) is the deliveries category, not online store. Test in Task 1.
4. An old phone without the new `quiet` channel must still get the alert (with sound), not lose it. Covered by keeping `notification` block in silent messages; checked by hand in Task 3.
5. One sale with 1 low product must keep today's single-product wording, not "1 products running low". Test in Task 4.

---

### Task 1: Levels in the database

**Files:**
- Create: `supabase/migrations/20261231072_notification_levels.sql`
- Create: `supabase/tests/notifications/levels_test.sh`

**Interfaces:**
- Produces:
  - `fn_notification_default_level(p_type text) RETURNS text` (`'sound'|'quiet'`), IMMUTABLE.
  - table `notification_type_levels (business_id uuid, type text, level text check in ('sound','quiet'), updated_at, primary key (business_id, type))`.
  - `notification_preferences.level text NULL check in ('sound','quiet','off')`; NULL means "follow `enabled`" (enabled=false -> off, else sound).
  - `fn_notification_level(p_business_id uuid, p_user_id uuid, p_type text, p_title text, p_direct boolean) RETURNS text` (`'ring'|'sound'|'quiet'|'off'`), STABLE SECURITY DEFINER, service_role only.
  - `fn_notification_push_plan(p_notification_id uuid) RETURNS TABLE(user_id uuid, level text, recent_same_type int)`, service_role only. Recipients = `fn_notification_recipients(...)` of that row; `recent_same_type` = other non-deleted notifications in the same business, same type, `created_at > row.created_at - interval '2 minutes'`, created before this row, addressed to that user or to nobody in particular (`user_id IS NULL`).
  - `set_business_notification_level(p_business_id uuid, p_type text, p_level text) RETURNS void`, authenticated, requires `settings.update`; refuses types that ring (`fn_ringing_alert_target(p_type, '', false) IS NOT NULL` or `p_type = 'Schedule Reminder'`) and levels other than sound/quiet.
  - `set_my_notification_level(p_business_id uuid, p_category text, p_level text) RETURNS void`, authenticated; writes `level` and keeps `enabled = (level <> 'off')`; locked category accepts only sound/quiet.
  - `get_my_notification_settings` result gains, per category, `"level"` (person's effective level for that category) and top-level `"businessLevels": [{type, level, rings}]` (all catalog types, `rings` true for ringing types) and `"canSetBusiness": bool`.
  - `device_fcm_tokens.last_sound_at timestamptz NULL`.

Effective level rule (the algorithm, verbatim):

```
if fn_ringing_alert_target(type, title, direct) is not null -> 'ring'
business := coalesce(notification_type_levels.level, fn_notification_default_level(type))
person   := preferences level for the type's category ('all' paused row counts as off),
            mapped from enabled when level is null; category for an 'Online Store' direct
            notification is 'deliveries' (same as notificationPreferences.ts categoryFor)
locked category: person := greatest-loudness(person, 'quiet')  -- never off
result   := quieter of (business, person)   -- order: sound > quiet > off
```

- [ ] **Step 1: Write the failing test** `supabase/tests/notifications/levels_test.sh`, in the style of `supabase/tests/regular_orders/pauses_test.sh` (source `../promotions/lib.sh`, business `B=b1000000-...`, users via `UID_OF`; look up `users.id` with `select id from users where auth_user_id = '<uid>'`). Assertions:
  - `fn_notification_default_level('Payment Received')` = `quiet`; `('Out Of Stock')` = `sound`; `('Something New')` = `sound`.
  - owner level for `Payment Received` = `quiet`; for `Online Store` titled `New online order` = `ring`.
  - `as owner "select set_business_notification_level('$B','Payment Received','sound')"` then level = `sound`.
  - `as cash` calling `set_business_notification_level` -> contains `does not allow` (no `settings.update`).
  - `set_business_notification_level('$B','Online Store','quiet')` as owner -> contains `rings`; and the online order still `ring` afterwards.
  - old switch: insert `notification_preferences (business_id,user_id,category,enabled) values (B, mgr, 'stock', false)` -> mgr level for `Out Of Stock` = `off`.
  - `as mgr "select set_my_notification_level('$B','stock','quiet')"` -> `quiet`; then `set_business_notification_level('$B','Out Of Stock','quiet')` and mgr `sound` request still yields `quiet` (person can't go above business).
  - `set_my_notification_level('$B','account','off')` -> error text contains `can't`.
  - rider direct `Online Store` titled `Order update` with deliveries category off -> `off`.
  - push plan: insert two `Out Of Stock` rows for role Owner 30 s apart; `recent_same_type` for the second = `1`; for a row 3 minutes later = `0`.
  - `as cash "select * from notification_type_levels"` runs without `permission denied`.
  - `get_my_notification_settings('$B')` as owner has `"canSetBusiness": true` and a `businessLevels` entry `{"type": "Online Store", ... "rings": true}`; as cash `"canSetBusiness": false`.

- [ ] **Step 2: Run it to see it fail**
  Run: `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh && C=supabase_db_isms-seedtest bash supabase/tests/notifications/levels_test.sh`
  Expected: FAIL lines (functions don't exist).

- [ ] **Step 3: Write the migration** with the interfaces above. Header comment names the spec. Redefine `get_my_notification_settings` keeping every existing key. Keep `set_my_notification_setting` working (it sets `level = NULL` so `enabled` rules). REVOKE from PUBLIC/anon; GRANT as listed; `GRANT SELECT ON notification_type_levels TO authenticated` with an RLS SELECT policy for active members of the business; no direct write policy (RPC only).

- [ ] **Step 4: Rebuild and run the test**
  Run the Step 2 command. Expected: every line `pass`, `FAIL` count 0.

- [ ] **Step 5: Permission checks**
  Run: `bash supabase/tests/permissions/permissions_test.sh` (follow its header for the target DB). Expected: no new failures.

- [ ] **Step 6: Commit**
  `git add -- supabase/migrations/20261231072_notification_levels.sql supabase/tests/notifications/levels_test.sh && git commit -m "feat: notification levels (ring, sound, quiet) in the database" -- supabase/migrations/20261231072_notification_levels.sql supabase/tests/notifications/levels_test.sh`

### Task 2: send-fcm follows the plan

**Files:**
- Create: `supabase/functions/send-fcm/pushPlan.ts`
- Modify: `supabase/functions/send-fcm/index.ts`
- Create: `src/test/pushPlanTests.ts`; Modify: `src/test/runTests.ts` (register it)

**Interfaces:**
- Consumes: `fn_notification_push_plan` and `device_fcm_tokens.last_sound_at` (Task 1).
- Produces:
  ```ts
  export type Level = 'ring' | 'sound' | 'quiet' | 'off';
  export type PushAction = 'ring' | 'sound' | 'silent' | 'skip';
  export const GROUP_WINDOW_MS = 120_000;
  export const SOUND_GAP_MS = 30_000;
  export function planPush(p: { level: Level; recentSameType: number; lastSoundAt: string | null; now: number }): PushAction;
  export function groupedTitle(title: string, recentSameType: number): string;
  ```
  Rules: ring -> `ring`; quiet/off -> `skip`; sound with `recentSameType > 0` -> `silent`; sound with `lastSoundAt` within `SOUND_GAP_MS` of `now` -> `silent`; else `sound`. `groupedTitle(t, 0)` = `t`; `groupedTitle(t, n)` = `` `${t} (+${n} more)` ``.

- [ ] **Step 1: Write the failing tests** `src/test/pushPlanTests.ts` (same `runTest` shape as `src/test/payLockTests.ts`):
  - `planPush({level:'ring', recentSameType:5, lastSoundAt: new Date(now-1000).toISOString(), now})` = `'ring'`
  - quiet -> `'skip'`; off -> `'skip'`
  - sound, 0 recent, no last sound -> `'sound'`
  - sound, 1 recent -> `'silent'`
  - sound, last sound 10 s ago -> `'silent'`; 31 s ago -> `'sound'`
  - `groupedTitle('Out of stock', 0)` = `'Out of stock'`; `groupedTitle('Out of stock', 4)` = `'Out of stock (+4 more)'`
- [ ] **Step 2:** `npm test` -> FAIL (module missing).
- [ ] **Step 3: Implement `pushPlan.ts`**, then in `index.ts`: for a database-webhook call with a notification id, call `fn_notification_push_plan(id)` instead of `fn_notification_recipients`; select `last_sound_at` with tokens; per token apply `planPush`. `skip` -> not sent. `silent` -> normal message but `android.notification.channel_id = 'quiet'`, no `sound`, `android.notification.tag = type`, `apns aps` without `sound` and with `thread-id = type`, title via `groupedTitle`. `sound` -> as today plus `tag = type`, then update that token row's `last_sound_at = now()`. `ring` -> existing `ringMessage` unchanged. Direct invocations (no notification id) keep today's path. If every token was skipped, set notification `status = 'delivered'` (it is in the list), not `failed`.
- [ ] **Step 4:** `npm test` -> PASS; `deno check supabase/functions/send-fcm/index.ts` -> no errors.
- [ ] **Step 5: Commit** (path-limited as in Task 1) `feat: pushes follow notification levels, repeats and close sounds go silent`.

### Task 3: Android quiet channel

**Files:**
- Modify: `android/app/src/main/java/com/kaykays/app/NotificationChannels.java`

**Interfaces:**
- Produces: channel id `"quiet"` (constant `QUIET`), `IMPORTANCE_LOW`, no sound, no vibration, name "Quiet alerts".

- [ ] **Step 1:** Add the channel in `ensure()` beside the others.
- [ ] **Step 2:** Build: `npm run build && npx cap sync android && (cd android && ./gradlew assembleDebug)`. Expected: BUILD SUCCESSFUL.
- [ ] **Step 3 (by hand, on a test phone after Task 2 is deployed to test):** two `Out Of Stock` notifications 20 s apart: first sounds, second appears silently and replaces the first in the tray. On a phone with the old build the second still arrives (with sound). Two new online orders at once: one ringing sound, the second shows after Accept (`RingService` already keeps a list, oldest first; this only confirms it). Record the result in the To finish list.
- [ ] **Step 4: Commit** `feat: quiet notification channel on Android`.

### Task 4: One stock alert per sale, app follows levels

**Files:**
- Modify: `src/services/notifications/notificationService.ts`, `src/services/notifications/notificationTemplates.ts`, `src/services/notifications/notificationPreferences.ts`, `src/stores/inventoryStore.ts`
- Create: `src/test/stockAlertTests.ts`; Modify: `src/test/runTests.ts`

**Interfaces:**
- Consumes: `get_my_notification_settings` new keys (Task 1).
- Produces:
  ```ts
  // notificationService.ts
  export interface StockAlertItem { name: string; stock: number; minStock: number; unit: string; out: boolean }
  export function stockAlertText(items: StockAlertItem[], out: boolean): { title: string; message: string } | null;
  NotificationService.createStockAlerts(items: StockAlertItem[]): void; // at most one "Out Of Stock" + one "Stock Almost Finished"
  // notificationPreferences.ts
  NotificationSettings gains: businessLevels: { type: string; level: 'sound' | 'quiet'; rings: boolean }[]; canSetBusiness: boolean;
  NotificationCategorySetting gains: level: 'sound' | 'quiet' | 'off';
  NotificationPreferences.levelFor(type: string, direct?: boolean): 'ring' | 'sound' | 'quiet' | 'off';
  NotificationPreferences.setMyLevel(businessId: string, category: string, level: 'sound'|'quiet'|'off'): Promise<void>;
  NotificationPreferences.setBusinessLevel(businessId: string, type: string, level: 'sound'|'quiet'): Promise<void>;
  ```
  `levelFor` mirrors the database rule without ring titles (returns `sound` before settings load). `isTypeEnabled` becomes `levelFor(...) !== 'off'`.

- [ ] **Step 1: Write the failing tests** `src/test/stockAlertTests.ts`:
  - one low item `{name:'Sugar', stock:2, minStock:5, unit:'kg', out:false}` -> `title` `'Running low'`, `message` `'Sugar: 2 kg left (you restock at 5).'` (today's single wording).
  - three low items Sugar, Milk, Bread -> title `'3 products running low'`, message `'Sugar, Milk and Bread are running low.'`
  - two out items Milk, Bread with `out=true` -> title `'2 products out of stock'`, message `'Milk and Bread are out of stock.'`
  - empty list -> `null`
  - with settings `{businessLevels:[{type:'Payment Received', level:'quiet', rings:false}], categories:[{category:'stock', types:['Out Of Stock'], level:'off', ...}]}` set via `NotificationPreferences` test hook: `levelFor('Payment Received')` = `'quiet'`, `levelFor('Out Of Stock')` = `'off'`, `levelFor('Unknown')` = `'sound'`.
- [ ] **Step 2:** `npm test` -> FAIL.
- [ ] **Step 3: Implement.** `deductStock` collects `StockAlertItem`s across the loop and calls `createStockAlerts` once after it, and shows one toast (`'3 products running low'` style, same text as the title); `adjustStock` calls `createStockAlerts([item])`. `createNotification` calls `handleIncomingPush` only when `levelFor(type) === 'sound'`. Add `NotificationPreferences` setters calling `set_my_notification_level` / `set_business_notification_level`, then `load`.
- [ ] **Step 4:** `npm test` -> PASS; `npx tsc --noEmit` -> no errors.
- [ ] **Step 5: Commit** `feat: one stock alert per sale; on-screen alerts follow levels`.

### Task 5: Settings screen

**Files:**
- Modify: `src/components/NotificationSettingsPanel.tsx`

**Interfaces:**
- Consumes: `NotificationPreferences` API (Task 4).

- [ ] **Step 1:** Remove the local `Switch`. Section **For me**: each category row with `Segmented` options Sound / Quiet / Off (`account`: Sound / Quiet), options above the business level disabled. Keep the existing "pause all" control, using the shared `Switch` from `src/components/shared/Switch.tsx`.
- [ ] **Step 2:** Section **For everyone here** shown only when `canSetBusiness`: each type with `Segmented` Sound / Quiet; ringing types show the text "Rings until accepted" and no control. One-line description: "Quiet ones show in the list without a sound."
- [ ] **Step 3: Check in the browser** (`npm run dev`, test DB, owner login): change Payment Received to Quiet, reload, still Quiet; sign in as a cashier: no "For everyone here" section.
- [ ] **Step 4:** `npx tsc --noEmit` and `npm test` -> pass.
- [ ] **Step 5: Commit** `feat: notification settings with sound, quiet and off`.

### Task 6: Documents and To finish

**Files:**
- Modify: `documentation/current/02-user-guide.md` (10.2 Notifications), `documentation/public/06-user-guide.md` (Notifications), `docs/TO_FINISH.md`; generated reference.

- [ ] **Step 1:** Search: `grep -rn -i "notification" documentation/public documentation/current README.md` and update every statement about sounds, settings and stock alerts. Label as "Not in a release yet". Update version line and date.
- [ ] **Step 2:** `python3 documentation/tools/generate_reference.py`, `python3 documentation/tools/build_current_pdf.py`, `python3 documentation/tools/build_public_pdf.py` -> each exits 0.
- [ ] **Step 3:** Add to the top of `docs/TO_FINISH.md` (finishing rule format):
  1. Apply on test: `npx supabase db push` (test project), then `bash scripts/check-live-grants.sh`.
  2. Deploy: `npx supabase functions deploy send-fcm` (test). Then send two stock alerts 20 s apart: one sound.
  3. **You:** install the new test app build on a phone; check a Quiet type (Payment Received) shows in the bell with no sound, and a new online order still rings.
  4. Promote to live with `npm run promote` once 1-3 pass.
- [ ] **Step 4: Commit** `docs: quieter notifications`.
