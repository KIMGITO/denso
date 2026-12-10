# Email screens, receiving fix, auto-draft and preview switch: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mail sent to the platform's domains always reaches the app (or is visibly kept as "Not filed"), email screens use one role-checkbox component and a calmer layout, and every editor with a preview auto-saves a draft and flips between editor and preview with one floating button.

**Architecture:** Three shared pieces in `src/components/shared/` (`RoleCheckboxes`, `useAutoDraft`, `PreviewSwitcher`) are used first by the Email screens, then by the website and campaign editors. Receiving moves from one `email_inbound_domain` to a list, and unfileable mail is stored in a new table instead of vanishing.

**Tech Stack:** React + TypeScript, Supabase (Postgres, edge function `email-webhook`), existing `FloatingButton` / `EditorActionBar` / `Checkbox` / `Switch` components.

**Spec:** Approved in conversation 2026-12-10 (design message "Why your support mail never arrived"). Drafts only: edits save to a draft by themselves; going live stays an explicit Save/Publish.

## Global Constraints

- Shared components only, no raw `<select>`, `<input type=checkbox>` (CLAUDE.md component rule).
- Every permission the app checks is enforced in the database too; new tables need `GRANT ... TO authenticated` plus RLS (CLAUDE.md permission rule).
- Docs in the same change: `documentation/public/`, `documentation/current/`, `README.md`, regenerate with `python3 documentation/tools/generate_reference.py`, rebuild PDFs with `build_current_pdf.py` and `build_public_pdf.py`.
- Unfinished steps go in `docs/TO_FINISH.md` (newest on top) and in the reply (finishing rule).
- Roles come from `getDynamicRoles()` in `src/utils/permissions.ts` (system plus custom), never a hard-coded list.
- Migration number after `20261231024`: use `20261231025`.

## Review Focus

- Mail to an address on a known domain with an unknown mailbox name (`hello@`) lands in Support, not dropped.
- Mail to a domain not on the list is stored as "Not filed" with the reason, never lost silently.
- Same email delivered twice by Resend (retry) is not stored twice (provider id unique).
- A custom role created in Roles appears in every role checkbox group without a code change.
- Auto-draft while offline or failing shows "Not saved" and keeps the typed text; it never reverts the form.
- Leaving an editor with an unsaved change asks first; the floating button does not cover the Save bar on a 360px phone.

---

### Task 1: Receiving accepts several domains and keeps what it can't file

**Files:**
- Create: `supabase/migrations/20261231025_email_inbound_domains.sql`
- Create: `supabase/tests/email/inbound_domains_test.sh` (follow the style of existing scripts in `supabase/tests/email/`)
- Modify: `supabase/functions/email-webhook/inbound.ts` (no change to Resend calls; pass `to` through unchanged)

**Interfaces:**
- Produces: `platform_settings.email_inbound_domains text[]` (backfilled from `email_inbound_domain`); table `email_inbox_unfiled (id uuid pk, provider_id text unique, from_address text, to_addresses text[], subject text, reason text, received_at timestamptz)`; `fn_email_inbox_receive(p jsonb)` unchanged signature, now returns `unfiled` count; RPC `platform_save_inbound_domains(p_domains text[]) returns void`; RPC `platform_list_unfiled() returns setof email_inbox_unfiled` (platform admins only).

- [ ] **Step 1: Write the failing test** `inbound_domains_test.sh`: with domains `{denso.co.ke, mail.denso.co.ke}`, calling `fn_email_inbox_receive` with `to=['support@denso.co.ke']` stores a thread in Support; `to=['hello@mail.denso.co.ke']` goes to Support; `to=['x@other.com']` adds one `email_inbox_unfiled` row with reason containing "domain"; calling twice with the same `providerId` leaves one row.
- [ ] **Step 2: Run it, expect FAIL** (`bash supabase/tests/email/inbound_domains_test.sh`; column missing).
- [ ] **Step 3: Write the migration:** add the array column and backfill, create `email_inbox_unfiled` with RLS (select for platform admins via `has_permission`), GRANT SELECT to authenticated and ALL to service_role, replace the `split_part(v_addr,'@',2) <> v_domain` check with `<> ALL (v_domains)`, insert an unfiled row (on conflict do nothing) when no address matched or receiving is off, keep `email_inbound_domain` filled with the first entry for older code. Add the two RPCs; the save RPC lower-cases, trims and rejects non-hostnames. Update `20261228001` behaviour (single-domain save) by making `saveInboundDomain` call the new RPC.
- [ ] **Step 4: Run the test, expect PASS**, then `bash scripts/check-live-grants.sh` expects no problems.
- [ ] **Step 5: Commit** `git commit -m "feat: receive mail for several domains and keep mail that can't be filed"`.

### Task 2: Mailboxes screen shows domains and the "Not filed" list

**Files:**
- Modify: `src/services/emailInbox.ts` (`saveInboundDomain` becomes `saveInboundDomains(domains: string[])`; add `loadUnfiled(): Promise<UnfiledRow[]>`)
- Modify: `src/features/email/MailboxesScreen.tsx`

**Interfaces:**
- Consumes: Task 1 RPCs.
- Produces: `UnfiledRow { id; from; to: string[]; subject; reason; receivedAt }`.

- [ ] **Step 1:** Domain field becomes a list editor (add/remove chips, each validated as a hostname); platform scope only.
- [ ] **Step 2:** New "Not filed" section under the list (platform scope): each row shows sender, subject, reason, time; empty state reads "Nothing is being dropped."
- [ ] **Step 3:** `npx tsc --noEmit` expects no errors. Open Email > Mailboxes in the dev app and add a second domain; expect it to persist after reload.
- [ ] **Step 4: Commit** `feat: mailboxes list receiving domains and unfiled mail`.

### Task 3: `RoleCheckboxes` shared component

**Files:**
- Create: `src/components/shared/RoleCheckboxes.tsx`
- Modify: `src/features/email/AutomationScreen.tsx` (replace the `STAFF_ROLES.map` group), `src/features/email/MailboxesScreen.tsx` (replace `CHOOSABLE` group), `src/features/email/labels.ts` (remove `STAFF_ROLES`)

**Interfaces:**
- Produces: `RoleCheckboxes({ value: string[]; onChange: (roles: string[]) => void; exclude?: readonly string[]; disabled?: boolean; allowAll?: boolean })`. Options are `Object.keys(getDynamicRoles())` minus `exclude`; includes "Everyone" toggle when `allowAll`; roles in `value` that no longer exist stay shown, marked "(removed role)", so they can be unticked.

- [ ] **Step 1:** Write a small vitest (`src/components/shared/RoleCheckboxes.test.tsx`): with a custom role added through `saveDynamicRoles`, it renders a checkbox for it; ticking calls `onChange` with the role added; `exclude={['Owner']}` hides Owner; a stale role in `value` is shown and removable.
- [ ] **Step 2:** `npx vitest run src/components/shared/RoleCheckboxes.test.tsx` expects FAIL, implement with the shared `Checkbox`, run again, expect PASS.
- [ ] **Step 3:** Swap the two usages; `grep -rn STAFF_ROLES src` expects no hits; `npx tsc --noEmit` clean.
- [ ] **Step 4: Commit** `feat: one role checkbox component fed by the app's real roles`.

### Task 4: Logs and Settings redesign

**Files:**
- Modify: `src/features/email/LogsScreen.tsx`, `src/features/email/SettingsScreen.tsx`
- Create: `src/components/shared/InfoFold.tsx` (`InfoFold({ title: string; children })`, a closed-by-default fold)

**Interfaces:**
- Produces: `InfoFold` for any long, low-priority explanation.

- [ ] **Step 1 (Logs):** Add a Refresh button (icon + "Refresh", re-runs `fetchPage`, spins while loading) beside the search; keep status chips on one scrolling row; badges `whitespace-nowrap`.
- [ ] **Step 2 (Settings):** The three Sending cards (Waiting now, Accepted today, Blocked addresses) get `min-w-0`, label `truncate`, number on its own line so labels never wrap; on 360px they stack two-plus-one. Move the five explanation bullets into `<InfoFold title="How sending works">`. Add a Refresh button that calls `loaded.reload`.
- [ ] **Step 3:** Check at 360px and 1280px in the dev app: no wrapped card labels, fold closed by default.
- [ ] **Step 4: Commit** `feat: calmer email logs and settings, refresh, no wrapping cards`.

### Task 5: `useAutoDraft` hook

**Files:**
- Create: `src/components/shared/useAutoDraft.ts`
- Create: `src/components/shared/DraftStatus.tsx` (small chip: "Saving...", "Saved to draft 14:05", "Not saved, retrying")
- Test: `src/components/shared/useAutoDraft.test.ts`

**Interfaces:**
- Produces: `useAutoDraft<T>({ value: T; save: (v: T) => Promise<void>; delayMs?: number /* default 800 */; enabled?: boolean }): { status: 'idle'|'saving'|'saved'|'error'; savedAt: Date|null; flush: () => Promise<void>; dirty: boolean }`. Saves the latest value after `delayMs` of no change; never overlaps two saves (queues the newest); `flush` saves immediately; failure keeps `dirty` true and retries on next change.

- [ ] **Step 1:** Tests with fake timers: one save after several fast changes; no save when value equals last saved; a change during an in-flight save triggers exactly one follow-up save with the newest value; a rejected save sets `status: 'error'` and keeps `dirty`.
- [ ] **Step 2:** Run, expect FAIL; implement; run, expect PASS.
- [ ] **Step 3: Commit** `feat: useAutoDraft hook and draft status chip`.

### Task 6: `PreviewSwitcher` shared component

**Files:**
- Create: `src/components/shared/PreviewSwitcher.tsx`
- Modify: `src/components/shared/FloatingButton.tsx` only if it must accept a toggled icon/label (prefer composing it).

**Interfaces:**
- Produces: `PreviewSwitcher({ id: string; editor: ReactNode; preview: ReactNode; breakpoint?: number /* default 1024 */ })`. At or above `breakpoint` renders editor and preview side by side. Below it renders one pane at a time with a `FloatingButton` (draggable, remembers position by `id`) that shows "Preview" while editing and "Back to editing" while previewing, and keeps each pane's scroll position when flipping.

- [ ] **Step 1:** Test: below the breakpoint only the editor is in the document, pressing the button shows the preview and hides the editor, pressing again restores the editor with the same scroll offset; above it both are present and no button renders.
- [ ] **Step 2:** Run, expect FAIL; implement; run, expect PASS.
- [ ] **Step 3: Commit** `feat: floating editor/preview switch for phones`.

### Task 7: Email template editor uses auto-draft and the switcher

**Files:**
- Modify: `src/features/email/TemplateEditor.tsx`
- Modify: `src/services/emailAdmin.ts` and migration `20261231025` (add `saveEmailTemplateDraft(businessId, kind, texts)` and a draft column/table so a draft is stored apart from the live template)

**Interfaces:**
- Consumes: `useAutoDraft`, `DraftStatus`, `PreviewSwitcher`.
- Produces: draft per (business, kind); the existing "Save" button becomes "Use these words" and publishes the draft after a confirmation line naming what changes ("New emails will use this version").

- [ ] **Step 1:** Wrap form + `PreviewFrame` in `PreviewSwitcher`; call `useAutoDraft` on `texts`; show `DraftStatus` in the header; load the draft (if any) before the live words and say "Draft from 14:05" with a "Discard draft" action.
- [ ] **Step 2:** Leaving with `dirty` true flushes first; Reset also clears the draft.
- [ ] **Step 3:** Add to `supabase/tests/email/` a case: draft save does not change what `send-email` renders; publishing does.
- [ ] **Step 4:** Check on a 360px viewport: edit, see "Saved to draft", tap the floating button to see the preview, tap again to return. Commit `feat: email editor saves drafts as you type and flips to preview`.

### Task 8: Roll the same behaviour into website and campaign editors

**Files:**
- Modify: `src/features/website/WebsiteView.tsx`, `src/features/marketing/CampaignEditor.tsx`, `src/features/website/ui.tsx`

**Interfaces:**
- Consumes: `useAutoDraft`, `PreviewSwitcher`; reuse each editor's existing draft-save call as `save`.

- [ ] **Step 1:** Investigate each editor's current preview placement and draft call (website already has draft/publish, 20261206002); wire `useAutoDraft` to that call; the existing Save-to-draft button now flushes and confirms with "Draft saved".
- [ ] **Step 2:** Wrap their preview areas in `PreviewSwitcher`; ensure `EditorActionBar` and the floating button don't overlap (button is draggable; default spot above the bar).
- [ ] **Step 3:** `npx tsc --noEmit` and the existing test suite expect pass; manual check on 360px for both editors.
- [ ] **Step 4: Commit** `feat: website and campaign editors auto-save drafts and flip to preview`.

### Task 9: Documentation and To finish

**Files:**
- Modify: affected files found by `grep -rn -i "mailbox\|inbound domain\|email logs\|draft" documentation/public documentation/current README.md docs/EMAIL_SYSTEM.md`
- Modify: `docs/TO_FINISH.md` (new section on top)

- [ ] **Step 1:** Update the documents; regenerate tables with `python3 documentation/tools/generate_reference.py`; rebuild PDFs with `python3 documentation/tools/build_current_pdf.py` and `python3 documentation/tools/build_public_pdf.py`.
- [ ] **Step 2:** To finish list, in order: (1) `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`; (2) `npx supabase functions deploy email-webhook --no-verify-jwt`; (3) **You:** Resend > Domains: confirm every domain you want mail for (e.g. `denso.co.ke`) shows Receiving enabled with its MX in Cloudflare; Resend > Webhooks has `email.received` ticked; (4) **You:** Console > Email > Mailboxes: add each receiving domain; (5) **You:** send a mail to `support@denso.co.ke`; within a minute it should show in Inbox > Support, or in Not filed with a reason.
- [ ] **Step 3: Commit** `docs: email receiving, role checkboxes, auto-draft and preview switch`.
