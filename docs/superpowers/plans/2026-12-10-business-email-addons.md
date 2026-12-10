# Business Email Add-ons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two paid add-ons: a handle on denso.co.ke (`kaykays@denso.co.ke`, optional `orders.kaykays@`) and receiving on a business's own verified domain (`support@kaykays.co.ke`), both feeding the existing Email Inbox.

**Architecture:** Two lookup tables (`business_email_handles`, `business_email_domains`) map the address a mail was sent to onto a business and mailbox. `fn_email_inbox_receive` tries them first and rewrites the recipient into the form the existing core already understands (`<mailbox>+<inbox key>@<main domain>`); everything else behaves as today and unmatched mail lands in `email_inbox_unfiled`. Replies pick a business From address by the same tables.

**Tech Stack:** Postgres/Supabase migrations (plpgsql), Deno edge functions (`supabase/functions`), React + TypeScript app (`src/`), bash DB tests (`supabase/tests/…/lib.sh`).

**Spec:** `docs/superpowers/specs/2026-12-10-business-email-addons-design.md`

## Global Constraints

- Add-on 2 requires the existing `own_domain` module; add-on 1 has no prerequisite.
- Handle: lower-case letters, digits, hyphen; 3 to 30 characters; one per business; reserved words refused: support, admin, info, welcome, postmaster, billing (plus the names in `INBOX_MAILBOXES.platform`).
- Mailbox names come only from the two existing lists (`email_mailboxes` in SQL, `INBOX_MAILBOXES` in `supabase/functions/shared/mailer.ts`); do not add a third list.
- Old handle keeps forwarding 60 days after a change (builder's call, spec leaves it open).
- Permissions are enforced in the database (`has_permission`) and edge functions use `requirePermission`; every new table with a policy gets its `GRANT` to `authenticated` (CLAUDE.md).
- Components: `SearchableDropdown`, `Input`, `NumberInput`, `Switch`, never raw `<select>`/controls.
- Add-ons are rows in `plan_modules` priced as a percentage of the plan (`20261231011`); permissions per add-on follow `20261231021`. Platform prices are whole shillings.
- Money: the add-on price uses the existing platform payment record; nothing else moves money.
- Docs: update every affected document, regenerate with `python3 documentation/tools/generate_reference.py`, rebuild PDFs, and write a numbered To finish list in `docs/TO_FINISH.md` (CLAUDE.md).
- Commit only when the owner asks; never add Claude attribution lines (memory: no-claude-attribution).

## Review Focus

1. Mail to a reserved or unknown handle: lands in `email_inbox_unfiled` with a reason, never dropped. (Task 2)
2. Handle typed with capitals, spaces or a dot in the wrong place (`Kay.Kays`, `kay kays`): refused with a plain message. (Task 1)
3. Two businesses racing for one handle: exactly one wins, the other gets "taken". (Task 1)
4. Business drops the add-on or `own_domain`: mail to its address is filed as unfiled ("add-on off"), sending falls back to the platform address. (Tasks 2, 3)
5. Own domain whose MX still points elsewhere: card shows "waiting", no mail is claimed as received, and changing MX warns first. (Tasks 4, 5)

---

### Task 1: Add-on modules, handle table, handle RPCs

**Files:**
- Create: `supabase/migrations/20261231030_business_email_addons.sql`
- Create: `supabase/tests/email/business_handles_test.sh`

**Interfaces:**
- Produces (SQL): table `business_email_handles(business_id uuid pk refs businesses, handle text unique, previous_handle text, previous_until timestamptz, updated_at timestamptz)`; modules `business_email` and `own_domain_email` in `plan_modules`; `fn_email_handle_valid(p text) returns text` (null when ok, else the plain-language reason); `business_email_handle_available(p_handle text) returns boolean`; `business_email_set_handle(p_business_id uuid, p_handle text) returns text` (the saved handle); `business_email_info(p_business_id uuid) returns jsonb` `{handle, address, previous_handle, previous_until, has_module, own_domain}`.

- [ ] **Step 1: Write the failing test `business_handles_test.sh`** using `supabase/tests/promotions/lib.sh` helpers like `inbound_domains_test.sh`: asserts `fn_email_handle_valid('Kay Kays')` contains "letters, digits"; `'ab'` refused as too short; `'support'` refused as reserved; `'kaykays'` null; `business_email_set_handle` by a user without the module returns an error containing "add-on"; by a permitted owner saves `kaykays`; a second business setting `kaykays` errors "taken"; changing to `kk-shop` keeps `previous_handle='kaykays'` with `previous_until` about 60 days ahead; `has_permission` denies a cashier without `email.manage_address` (new permission, see step 3).
- [ ] **Step 2: Run to verify it fails.** Run: `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh && C=supabase_db_isms-seedtest bash supabase/tests/email/business_handles_test.sh`. Expected: FAIL, functions do not exist.
- [ ] **Step 3: Write the migration.** Insert the two `plan_modules` rows (`tier 'advanced'`, `addable true`, sort 140 and 150) and add their `module_permissions` patterns (`email.manage_address` to `business_email`; `email.manage_domain` to `own_domain_email`) the way `20261231021` did. Create the table with RLS read for members holding the permission, grant `SELECT` to `authenticated`, `ALL` to `service_role`. Implement the four functions above as `SECURITY DEFINER`, gated by `has_module` and `has_permission`; uniqueness is the index, and the function turns a unique violation into "taken". Rename keeps the old handle in `previous_handle`/`previous_until = now() + interval '60 days'`.
- [ ] **Step 4: Run the test.** Expected: all assertions pass.
- [ ] **Step 5: Add both modules to the pricing maths** by checking `supabase/tests/saas/addon_pricing_test.sh` and `addon_permissions_test.sh` still pass. Run both. Expected: PASS.
- [ ] **Step 6: Commit** (only when the owner asks): `git add supabase/migrations/20261231030_business_email_addons.sql supabase/tests/email/business_handles_test.sh`.

### Task 2: Receiving by handle and by own domain

**Files:**
- Modify: `supabase/migrations/20261231030_business_email_addons.sql` (append) 
- Create: `supabase/tests/email/business_receiving_test.sh`

**Interfaces:**
- Consumes: Task 1 tables and modules; `fn_email_inbox_receive(jsonb)` and `fn_email_inbox_receive_core(jsonb)` from `20261231025`.
- Produces: table `business_email_domains(business_id uuid, domain text unique, resend_domain_id text, receiving_status text check in ('waiting','receiving','failing'), receiving_verified_at timestamptz)`; `fn_email_resolve_recipient(p_address text) returns jsonb` `{business_id, mailbox, reason}`; `fn_email_inbox_receive` extended to call it before the core.

- [ ] **Step 1: Write the failing test `business_receiving_test.sh`.** Cases (each calls `fn_email_inbox_receive` with a `to` address and checks `email_threads` / `email_inbox_unfiled`): `kaykays@denso.co.ke` files into that business, mailbox `support`; `orders.kaykays@denso.co.ke` into `orders`; `Orders.Kaykays@Denso.co.ke` the same; `junk.kaykays@denso.co.ke` (not a mailbox) goes to `support`; `nobody@denso.co.ke` is unfiled with reason "No business uses this address"; the old handle within 60 days still files, after `previous_until` is unfiled; handle for a business without the module is unfiled "add-on off"; `support@kaykays.co.ke` with domain row `receiving` files into `support`; same with status `waiting` is unfiled "domain not receiving yet"; the random-key route (`support+<key>@denso.co.ke`) still files as before.
- [ ] **Step 2: Run to verify it fails.** Run the test as in Task 1. Expected: FAIL.
- [ ] **Step 3: Implement `fn_email_resolve_recipient(p_address text)`** (`STABLE`, `SECURITY DEFINER`, `service_role` only). For the main or extra platform domain, split the local part on the last dot: `<mailbox>.<handle>` or bare `<handle>` (mailbox `support`); skip addresses containing `+` (old route). For other domains look up `business_email_domains` with status `receiving`; local part is the mailbox. Check the right module (`business_email` or `own_domain_email` and `own_domain`) with `has_module`. Mailbox not in `email_mailboxes` falls back to `support`. Extend `fn_email_inbox_receive`: for each recipient, if resolved, replace it with `<mailbox>+<businesses.email_inbox_key>@<main domain>` before calling the core; if not resolved and the reason is set, insert into `email_inbox_unfiled` with that reason.
- [ ] **Step 4: Run the test.** Expected: all pass. Then `inbound_domains_test.sh` and `email_inbox_test.sh`. Expected: still pass (rerun once if the known flaky check appears).
- [ ] **Step 5: Commit** (only when asked).

### Task 3: Sending from the business address

**Files:**
- Modify: `supabase/functions/shared/mailer.ts` (From and Reply-To choice, next to `inboxReplyAddress`)
- Modify: `supabase/functions/email-drain/` (pass the business address to the mailer where the reply `inbox` payload is read)
- Modify: `supabase/functions/shared/email/` helpers only if they build From
- Test: `supabase/tests/functions/` (new `business_from_test.ts`, same style as `email_render_test.ts`)

**Interfaces:**
- Consumes: `business_email_info(p_business_id)` from Task 1 and the verified own-domain sender the branded email already uses.
- Produces: `businessFromAddress(info: {handle?: string; ownDomain?: {domain: string; verified: boolean}; mailbox: string; platformDomain: string}): string | undefined` and `businessReplyTo(...)` in `mailer.ts`.

- [ ] **Step 1: Write the failing Deno test.** Cases: handle only gives `orders.kaykays@denso.co.ke`; verified own domain gives `support@kaykays.co.ke`; own domain unverified falls back to handle address; no add-on gives `undefined` so the existing platform address and `+key` Reply-To are used unchanged.
- [ ] **Step 2: Run to verify it fails.** Run: `deno test supabase/tests/functions/business_from_test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the two functions in `mailer.ts`** and use them in the drain where From/Reply-To are set for business emails. Display name stays the business name. A mail the add-on is off for must produce the exact same headers as today.
- [ ] **Step 4: Run** the new test plus `supabase/tests/functions/email_render_test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** (only when asked).

### Task 4: Own-domain receiving status

**Files:**
- Modify: `supabase/functions/website-domain/` (new action `receiving`)
- Modify: `supabase/migrations/20261231030_business_email_addons.sql` (append `business_email_domain_set(p_business_id uuid, p_domain text)` and `business_email_domain_status(p_business_id uuid, p_status text)`)
- Test: `supabase/tests/email/business_domain_test.sh`

**Interfaces:**
- Consumes: `business_email_domains` from Task 2; Resend domain data already stored for sending.
- Produces: edge action `receiving` returning `{status: 'waiting'|'receiving'|'failing', mx: {host: string; priority: number}, existing_mx: string[]}`; RPC `business_email_domain_set` (needs `own_domain_email` + `email.manage_domain`).

- [ ] **Step 1: Write the failing DB test.** A permitted owner sets `kaykays.co.ke` and it starts `waiting`; the same domain cannot be set by another business; without `own_domain` the call fails with "own web address".
- [ ] **Step 2: Run to verify it fails.** Expected: FAIL.
- [ ] **Step 3: Implement the RPCs, then the `receiving` action** in `website-domain`: ask Resend for the domain's receiving record and the status, resolve the domain's current MX with DNS over HTTPS to list `existing_mx` (so the app can warn), update status through `business_email_domain_status`, and use `requirePermission('email.manage_domain')`. Never mark `receiving` unless Resend says so.
- [ ] **Step 4: Run** the DB test and `deno check supabase/functions/website-domain/index.ts`. Expected: PASS.
- [ ] **Step 5: Commit** (only when asked).

### Task 5: Screens in Website → Email

**Files:**
- Create: `src/components/website/BusinessEmailAddressCard.tsx`
- Create: `src/components/website/EmailReceivingCard.tsx`
- Modify: the Website email screen that mounts `EmailDomainCard` (find with `grep -rn "EmailDomainCard" src`)
- Modify: `src/utils/permissions.ts`, `src/utils/screens.ts` only if the new permissions must be listed
- Test: `src/test/businessEmailTests.ts`, registered in `src/test/runTests.ts`

**Interfaces:**
- Consumes: `business_email_info`, `business_email_handle_available`, `business_email_set_handle`, `business_email_domain_set`, edge action `receiving`.
- Produces: `BusinessEmailAddressCard({ businessId }: { businessId: string })`, `EmailReceivingCard({ businessId }: { businessId: string })`, and pure helpers `describeHandleError(reason: string): string` and `receivingWarning(existingMx: string[]): string | null` in `src/utils/businessEmail.ts`.

- [ ] **Step 1: Write the failing unit tests** in `businessEmailTests.ts` for the two helpers: `receivingWarning(['aspmx.l.google.com'])` returns a message naming Google and offering the sub-domain option; `receivingWarning([])` is `null`; `describeHandleError` maps reserved, short, taken and bad-character reasons to plain sentences.
- [ ] **Step 2: Run to verify it fails.** Run: `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement `src/utils/businessEmail.ts`, then the two cards.** Address card: `Input` for the handle with debounced availability, shows the full address with copy button, mailbox list as read-only rows with role badges from the existing mailbox access, and the old handle with its end date. Receiving card: only visible with `own_domain` and `own_domain_email`; shows the MX record to add, the status chip (same colours as `EmailDomainCard`), a "Check now" button, and the `receivingWarning` before the first change. A business without the add-on sees a one-line "Add this to your plan" link to the plan chooser.
- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** (only when asked).

### Task 6: Docs, generated tables, To finish

**Files:**
- Modify: `documentation/public/` and `documentation/current/` pages that describe email, add-ons or the Website screen (find with `grep -rln "own_domain\|Email Inbox\|add-on" documentation README.md`)
- Modify: `docs/TO_FINISH.md` (newest at top), `docs/ENVIRONMENTS.md` (receiving domain per environment)
- Regenerate: `python3 documentation/tools/generate_reference.py`, `python3 documentation/tools/build_current_pdf.py`, `python3 documentation/tools/build_public_pdf.py`

- [ ] **Step 1: Update each affected document** with only what the code shows, naming files; update the version line and date; public documents carry no prices or live URLs.
- [ ] **Step 2: Regenerate the tables and rebuild both sets of PDFs** with the three commands above. Expected: no errors and the PDFs' timestamps change.
- [ ] **Step 3: Write the To finish list** at the top of `docs/TO_FINISH.md`: (1) `npx supabase db push`, then `bash scripts/check-live-grants.sh`; (2) deploy `website-domain` and `email-drain` with the project's usual deploy command; (3) **You:** on live, set up Resend receiving (MX on the receiving domain, the `email.received` webhook, `RESEND_WEBHOOK_SECRET`); (4) on test, buy the add-on, set a handle, send a mail to `<handle>@<test domain>` and see it in the Email Inbox; (5) **You:** set add-on percentages in Console > Pricing maths after checking the Resend domain-slot cost; (6) on a real own domain, add the MX record and see the card turn to "receiving" after a test mail arrives.
- [ ] **Step 4: Run the whole check:** `npm test`, `npx tsc --noEmit`, the three email DB tests, `supabase/tests/permissions/permissions_test.sh`. Expected: all PASS.
- [ ] **Step 5: Commit** (only when asked).
