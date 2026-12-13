# Compose Email Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owners and admins write styled emails to chosen workers; platform admins do the same to company owners.

**Architecture:** A broadcast is one row (`email_broadcasts`: subject, blocks, audience, status). Sending resolves the people and their values in the database and queues one outbox row each through `fn_email_queue`. `email-drain` renders two new kinds from the blocks. One React screen serves both scopes (`businessId` null = platform).

**Tech Stack:** Postgres (Supabase RPCs, RLS), Deno edge functions, React + TypeScript + Tailwind, bash DB tests, `tsx` unit tests.

**Spec:** `docs/superpowers/specs/2026-12-13-compose-email-design.md`

## Global Constraints

- Never credit Claude in a commit. Work in a worktree on branch `compose-email`; the main folder holds other sessions' uncommitted work. Commit by path.
- Migration file: `supabase/migrations/20261231043_compose_email.sql`. Re-check the number is free on every branch before committing.
- Never push to live. Test project only, through the normal `test` branch.
- Shared components only: `SearchableDropdown`, `Input`, `Switch`, `Checkbox`, `Segmented`, `FilterChips`. No raw `<select>`.
- New tables: RLS on, GRANT to `service_role`; reads and writes only through the RPCs. Tables with `business_id` get the `trg_zz_plan_read_only` trigger.
- Money `KSh 1,250.00` (2 decimals). Limits: 30 blocks, text 3000, heading 120, button label 40, subject 150, links and pictures `https://`.
- Simple words in the app, no emojis.

## Review Focus

1. Send pressed twice, or a retry after a timeout: each person still gets one email (Task 2).
2. A person with only one name, so no `last_name`: left out and named when the email uses it, included when it doesn't (Task 2).
3. `{{first_nmae}}` typed by hand, or a lone `{{`: can't be sent, and the screen names the mistake (Tasks 1, 2, 4).
4. A worker removed, or a company archived, between scheduling and the send time: gets nothing (Task 2).
5. Text holding `<script>`, or a `javascript:` link: escaped or refused (Tasks 1, 2).

## File Structure

| File | Job |
|---|---|
| `supabase/migrations/20261231043_compose_email.sql` | table, kinds, permission, bucket, RPCs |
| `supabase/functions/shared/email/templates/broadcast.ts` | blocks to email |
| `supabase/functions/email-admin/index.ts` | preview and test of a broadcast |
| `src/services/emailBroadcasts.ts` | types, RPC calls, values list, checks |
| `src/features/email/ComposeScreen.tsx` | list of drafts, templates, scheduled, sent |
| `src/features/email/compose/ComposeEditor.tsx`, `BlockEditor.tsx`, `PeoplePicker.tsx`, `SentDetail.tsx` | the editor and its parts |
| `supabase/tests/email/compose_email_test.sh`, `supabase/tests/functions/email_render_test.ts`, `src/test/composeEmailTests.ts` | tests |

---

### Task 0: Worktree and the two finished fixes

- [ ] Create worktree `.claude/worktrees/compose-email`, branch `compose-email`, from `business-screen-billing`.
- [ ] Copy in only this session's hunks (top button row in `TemplateEditor.tsx`; unread counts in `EmailView.tsx`, `InboxScreen.tsx`, `ThreadView.tsx`, `PlatformConsoleView.tsx`; the two guide edits). Leave other sessions' hunks in those files out.
- [ ] Run `npx tsc --noEmit` (no output) and `npm test` (ends "All Application Unit Tests Completed Successfully!"). Commit `fix: template buttons in one row on top; unread email counts drop when an email is opened`.

### Task 1: Render a broadcast

**Files:** Create `templates/broadcast.ts`; modify `blocks.ts`, `types.ts`, `render.ts`, `samples.json`, `mailer.ts`; test `email_render_test.ts`.

**Interfaces — Produces:**
```ts
export type BroadcastBlock =
  | { t: "heading"; text: string } | { t: "text"; text: string }
  | { t: "image"; url: string; alt: string } | { t: "button"; label: string; url: string }
  | { t: "notice"; text: string };
// Payload gains: blocks?: BroadcastBlock[]; values?: Record<string, string>; broadcastSubject?: string
// Kinds: "staff_message" (business, mailbox "team"), "platform_owner_message" (platform, mailbox "support")
```

- [ ] Write failing tests:
  - both kinds render subject `Hi {{first_name}}` as `Hi Mary`, and each block type in HTML and plain text
  - `<script>` in a text block comes out as `&lt;script&gt;`
  - `{{first_nmae}}` throws `TemplateError` "Unknown variable {{first_nmae}}."; an empty `last_name` throws "{{last_name}} has no value for this email."
  - `javascript:alert(1)` as a button or picture address throws `TemplateError` "Links must start with https://."
- [ ] Run the functions tests with the command at the top of `email_render_test.ts`; they fail with `No template for "staff_message"`.
- [ ] Implement. Fill `{{...}}` in block text and labels with `fill()`; values are never treated as templates themselves. Add a `heading` block to `blocks.ts` (HTML and text). The email's own top heading stays empty, as in `inbox.ts`. Add `staff_message` to the `team` mailbox group; `platform_owner_message` falls back to Support for replies and is sent from `support`.
- [ ] Tests pass. Commit `feat: render emails written in blocks`.

### Task 2: Database

**Files:** Create the migration and `compose_email_test.sh`; modify `src/utils/permissions.ts`, `src/test/` permission comparison if it needs the new code.

**Interfaces — Produces** (all SECURITY DEFINER, EXECUTE to `authenticated`):
```sql
email_broadcasts(id uuid pk, business_id uuid null, name text, subject text, blocks jsonb, audience jsonb,
  status text check in ('draft','template','scheduled','sent','cancelled'), send_at, sent_at, created_by, updated_at)
-- audience: {"mode":"all"} | {"mode":"roles","roles":[]} | {"mode":"plans","plans":[]}
--         | {"mode":"status","status":[]} | {"mode":"people","ids":[]}   (ids: user ids, or tenant ids for owners)
email_broadcast_people(p_business_id uuid, p_audience jsonb) returns jsonb
  -- [{id, name, email, detail, values:{...}}]   detail = role or company
email_broadcast_save(p_id uuid, p_business_id uuid, p_fields jsonb, p_status text) returns uuid  -- draft | template
email_broadcast_list(p_business_id uuid) returns jsonb      -- with counts: people, delivered, opened, problems
email_broadcast_get(p_id uuid) returns jsonb                -- with recipients: [{name,email,status,error,openedAt}]
email_broadcast_check(p_id uuid) returns jsonb              -- {willGet, noEmail:[name], missing:[{name,value}], days}
email_broadcast_send(p_id uuid, p_send_at timestamptz default null) returns jsonb  -- same shape as check
email_broadcast_cancel(p_id uuid), email_broadcast_delete(p_id uuid) returns void
run_email_broadcasts() returns void                         -- service_role; pg_cron every minute
```

- [ ] Write `compose_email_test.sh` in the style of `email_inbox_test.sh`, asserting:
  - Owner and Admin can send; the cashier gets "not allowed"; a cashier given `email.send_workers` can; business B2's owner can't open B1's broadcast
  - a business owner can't create or read a broadcast with `business_id` null; a platform admin can
  - people excludes Support, Supplier and inactive members; owners exclude archived companies; roles, plans, status and people modes each pick the right rows
  - sending twice leaves one outbox row per person
  - a worker with one name is in `missing` when the email uses `{{last_name}}`, and gets it when it doesn't
  - an unknown or unfinished `{{` , a `javascript:` link, a 31st block and an empty subject are each refused with a plain message
  - scheduled: nothing queued until due; people are worked out at send time, so a worker removed meanwhile gets nothing; cancel stops it
  - cap 2 with 5 people gives 3 send days; cap NULL gives 1
  - `amount_due` reads `KSh 1,250.00` form
- [ ] Run `C=supabase_db_isms-seedtest bash supabase/tests/email/compose_email_test.sh`; it fails on the missing function.
- [ ] Write the migration. Decisions:
  - kinds: both in category `inbox` (keeps them off Templates and Automation); `staff_message` purpose `staff`, mandatory; `platform_owner_message` purpose `staff`, not mandatory, so it shows in My emails
  - queue with `fn_email_queue(..., p_dedupe => 'bcast:'||id||':'||person id, p_ref_type => 'broadcast', p_ref_id => id, p_explicit => true)`; lock the broadcast row `FOR UPDATE` first
  - values: workers from `users`/`business_memberships`/`businesses`/`tenants`; owners from `fn_email_tenant_owner`, `fn_tenant_plan`, `fn_next_bill`; dates as `13 Dec 2026`, Africa/Nairobi
  - `platform_settings.email_broadcast_daily_cap integer DEFAULT 80`; spread with `p_send_after`, counting broadcast rows already planned for each day
  - permission `email.send_workers`: granted to saved Owner and Admin roles as in part 4 of `20261231021`; not a default for Manager; not for Support
  - public bucket `email-media`, 5 MB, jpeg/png/webp/gif, folder = business id (`email.send_workers`) or `platform` (platform admin)
  - the rollback steps in the header comment
- [ ] The new test passes, then `bash scripts/run-db-tests.sh` passes. Commit `feat: write emails to workers and company owners (database)`.

### Task 3: Preview and test

**Files:** Modify `supabase/functions/email-admin/index.ts`, `supabase/functions/shared/cors.ts` only if needed.

**Interfaces — Produces:** POST `{ action: "broadcast_preview" | "broadcast_test", businessId, subject, blocks, values }` -> `{ subject, html, text }`, `{ ok, to }` or `{ error }`.

- [ ] Add a render test: the preview input for both kinds gives the same HTML as the sender's for the same values.
- [ ] Implement before the `TEMPLATES[kind]` check. Needs `email.send_workers` on the business, or platform admin. The test goes only to the caller's own email and shares the 10-an-hour `mailtest:` limit.
- [ ] Tests pass. Commit `feat: preview and test emails before sending`.

### Task 4: App service and checks

**Files:** Create `src/services/emailBroadcasts.ts`, `src/test/composeEmailTests.ts`; modify `src/test/runTests.ts`.

**Interfaces — Produces:**
```ts
export const WORKER_VALUES: { key: string; label: string }[]; export const OWNER_VALUES: typeof WORKER_VALUES;
export function problemsIn(subject: string, blocks: BroadcastBlock[], known: string[]): string[];
export function moveBlock(blocks: BroadcastBlock[], from: number, to: number): BroadcastBlock[];
// plus one typed function per RPC in Task 2 and per action in Task 3, and uploadEmailPicture(businessId, file): Promise<string>
```
- [ ] Failing tests: both lists match the spec's keys exactly; `problemsIn` returns `[]` for a good email and one plain sentence each for an empty subject, no blocks, an unknown value (named), an unfinished `{{`, a non-https link and an empty text block; `moveBlock` ignores moves off either end.
- [ ] Implement; `npm test` passes. Commit `feat: compose email service`.

### Task 5: Compose screen

**Files:** Create the `ComposeScreen` and `compose/` files; modify `EmailView.tsx`, and `utils/screens.ts` so `email.send_workers` opens Email.

- [ ] `EmailView`: add `compose` ("Compose", `PenLine` icon) after Inbox, shown when `canSend`; the Console passes `canSend` true.
- [ ] `ComposeScreen`: New email button; `FilterChips` Drafts, Templates, Scheduled, Sent. Opening a template makes a new draft from it.
- [ ] `ComposeEditor`: top row as in `TemplateEditor` (Back, Save as template, Send me a test, Send) in one line, icons on phones; `PreviewSwitcher`, `useAutoDraft` and `DraftStatus` as there. Preview uses the first chosen person, with a dropdown to pick another.
- [ ] `BlockEditor`: add buttons for the five pieces, up, down and remove on each; a tapped value goes in at the cursor of the last used box.
- [ ] `PeoplePicker`: the modes from the spec with a live "12 people" count and a searchable tick list.
- [ ] Send sheet: calls `email_broadcast_check`; shows the count, the people left out and why, and "Goes over 3 days" when `days > 1`; then Send now or a date and time. Send is disabled while `problemsIn` finds anything or nobody would get it.
- [ ] `SentDetail`: people with `STATUS_INFO` badges; Cancel on scheduled ones.
- [ ] `npx tsc --noEmit` and `npm test` pass. Run the app against the test project and check at 360 px and 1280 px, worker and platform side: write, preview, test, send, reply arrives in Inbox. Commit `feat: compose emails to workers and company owners`.

### Task 6: Documents and To finish

- [ ] Update `documentation/current/` (user guide Email section, admin guide Roles and Console email, technical documentation), `documentation/public/02-features.md`, `docs/EMAIL_SYSTEM.md`; label it "not in a release yet".
- [ ] Run `generate_reference.py`, `build_current_pdf.py`, `build_public_pdf.py`.
- [ ] Add to the top of `docs/TO_FINISH.md`: migration, `email-drain` and `email-admin` deploys to test, `check-live-grants.sh`, **You:** send one email to a worker and one to an owner on test, then promote. Commit `docs: composing emails`.
