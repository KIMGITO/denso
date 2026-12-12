# Subscription Renewals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Companies on a paid plan renew without anyone at Denso stepping in. A saved card is charged on the paid-up date for the plan plus add-ons, after reminder emails. M-Pesa payers get reminders and a one-tap prompt. Owners can see the next bill, turn auto-renew off, remove the card, cancel, and schedule a smaller plan or fewer add-ons from the paid-up date.

**Architecture:** One daily database job (`run_subscription_renewals`, pg_cron 05:00 UTC = 08:00 Nairobi) decides who is due. It applies any scheduled change, creates one renewal charge per period on the existing platform ledger (`platform_charges`), and asks the `platform-pay` edge function (action `renew`) to charge the saved Paystack authorization. Success settles through the existing webhook and `platform_settle_paystack` path. Subscription charges paid through Paystack are now auto-approved. Failures go through `platform_attempt_failed`, which also counts automatic retries (days 0, 1, 3 and 5 after the date). The money path does not change: charge → checkout → payment → `fn_platform_post` → `fn_platform_rechain`.

**Tech Stack:** Supabase Postgres (plpgsql, SECURITY DEFINER RPCs, RLS + GRANTs, pg_cron, `net.http_post` with Vault `project_url`/`service_role_key`). Deno edge functions (`supabase/functions/platform-pay`, `platform-webhook`, `payment-sweep`, `shared/email`). React + TypeScript strict (`src/components/plan/`). Tests: `supabase/tests/saas/*.sh` (helpers from `../promotions/lib.sh`), Deno tests in `supabase/tests/functions/`, app tests through `npm test`.

**Spec:** `docs/superpowers/specs/2026-12-12-subscription-renewals-design.md`

## Global Constraints

- Migration file: `supabase/migrations/20261231037_subscription_renewals.sql` (one file, appended to task by task). Latest existing file is `20261231036_email_clean_addresses.sql`.
- Redefine functions from their **latest** version:
  - `platform_settle_paystack` from `20261231016`.
  - `platform_start_attempt` from `20261231022`.
  - `platform_attempt_failed` from `20261231032`.
  - `run_email_schedules` from `20261223001`.
- Money rules:
  - No new kind of money movement. A renewal is a `platform_charges` row of kind `subscription` and is posted by the existing `fn_platform_post`.
  - No refunds.
  - Every test that pays checks debits = credits and that the Paystack balance moved by the amount net of the fee.
- Number rules: money is `numeric(14,2)`. The app uses `formatMoney`/`roundMoney`, never `toFixed`.
- Permissions:
  - Every owner RPC checks that the caller owns the company (`tenants.owner_user_id`) inside the function.
  - New table `platform_saved_cards` has RLS on and **no** SELECT grant for `authenticated`. It is read through `my_subscription` only.
  - `service_role` gets what the job and edge function need.
  - `bash scripts/check-live-grants.sh` and `supabase/tests/permissions/permissions_test.sh` must still pass.
- The secret `PLATFORM_PAYSTACK_SECRET_KEY` already exists. No new secret, and nothing is printed.
- Components:
  - `Switch` for auto-renew.
  - `Checkbox` for "Renew automatically with this card".
  - `Segmented`/`SearchableDropdown` in the plan chooser.
  - No raw `<select>`.
  - Loading uses the shared `Loader`.
- Trial, manual-pay, one-time and agreed-price companies keep today's behaviour. Agreed price still goes through `request_plan_change`.
- No Claude attribution lines in commits. Commit only when the owner says so. No deploys and no `db push`; those go on the To finish list.
- Documentation rule:
  - Update `documentation/current/02`, `03` and `04`, and `documentation/public/06` (no prices).
  - Run `python3 documentation/tools/generate_reference.py`.
  - Rebuild both PDF sets.

## Review Focus

1. **Owner pays by hand during the grace days.** The next job run must not charge the card again. The rechain moves `current_period_end`, so the due check fails. Test in Task 3.
2. **Paid in advance.** If `current_period_end` is more than a cycle ahead, there is no charge and no reminder until the right day. Test in Task 3.
3. **Upgrade after a scheduled downgrade, or on the due day.** A paid upgrade clears `next_*`, and the bill uses the add-ons now on the plan. Test in Task 2.
4. **The job runs twice, or the webhook is replayed.** The result is one charge and one payment: a unique index on `(tenant_id, renewal_period_start)`, plus the idempotency settle already has. Test in Task 3 and in the Deno test in Task 5.
5. **Card that can't be reused** (`authorization.reusable = false`, or an M-Pesa or wallet charge). It is not saved, and the owner sees "This card can't be saved for automatic renewal". Deno test in Task 5.
6. **Agreed-price company.** `owner_schedule_change` refuses it. Test in Task 2.
7. **Downgrade while over the limits.** The change is refused with the counts in the message. Test in Task 2.

---

### Task 1: Schema, saved cards, owner subscription RPCs, next bill

**Files:**
- Create: `supabase/migrations/20261231037_subscription_renewals.sql`
- Create: `supabase/tests/saas/renewals_test.sh`

**Interfaces:**
- `ALTER TABLE public.tenant_subscriptions ADD COLUMN`:
  - `auto_renew boolean NOT NULL DEFAULT false`
  - `next_plan_code text`
  - `next_billing_cycle text`
  - `next_addons text[]`
  - `change_scheduled_at timestamptz`
  - `cancelled_at timestamptz`
  - `cancel_reason text`
  - `renewal_failures integer NOT NULL DEFAULT 0`
  - `last_renewal_attempt_at timestamptz`
  - `card_save_note text` (`'card_not_reusable'` when a card was asked to be saved but can't be; cleared when one is saved)
- `CREATE TABLE public.platform_saved_cards`:
  - `id uuid pk`
  - `tenant_id uuid NOT NULL REFERENCES tenants`
  - `authorization_code text NOT NULL`
  - `email text NOT NULL`
  - `brand text`
  - `last4 text`
  - `exp_month int`
  - `exp_year int`
  - `signature text`
  - `saved_by uuid`
  - `saved_at timestamptz default now()`
  - `removed_at timestamptz`

  Add a unique partial index on `(tenant_id) WHERE removed_at IS NULL`. Turn RLS on with no policies, `REVOKE ALL FROM anon, authenticated`, and `GRANT ALL TO service_role`.
- `ALTER TABLE public.platform_charges ADD COLUMN renewal_period_start date` plus `CREATE UNIQUE INDEX platform_charges_one_renewal ON platform_charges(tenant_id, renewal_period_start) WHERE renewal_period_start IS NOT NULL AND status <> 'cancelled'`.
- `ALTER TABLE public.platform_checkouts ADD COLUMN auto boolean NOT NULL DEFAULT false, ADD COLUMN save_card boolean NOT NULL DEFAULT false`.
- `fn_next_bill(p_tenant uuid) RETURNS jsonb` (internal, not granted to authenticated):
  - Returns `{due_on, plan_code, billing_cycle, addons, price, card_fee, total}`.
  - Uses `next_*` when set, else the current plan.
  - `price` comes from `fn_platform_rate(...)` for one cycle, `card_fee` from `fn_platform_fee('card', price)`, and `total = price + card_fee`, all `round(...,2)`.
  - Returns NULL for trial, manual, one-time, suspended-for-delete, or cancelled companies.
- `my_subscription(p_tenant uuid) RETURNS jsonb` (owner only, GRANT authenticated): `fn_next_bill` plus `{auto_renew, card:{brand,last4,exp_month,exp_year}|null, scheduled:{plan_code,billing_cycle,addons}|null, cancelled_at, renewal_failures, card_save_note, agreed_price boolean}`.
- `owner_set_auto_renew(p_tenant uuid, p_on boolean) RETURNS void`. Turning it on needs a saved card, otherwise it raises `'Add a card first'`. Turning it on also clears `cancelled_at`.
- `owner_cancel_subscription(p_tenant uuid, p_reason text) RETURNS void`. Sets `auto_renew=false`, `cancelled_at=now()`, `cancel_reason`, clears `next_*`, and queues `subscription_cancelled` (the kind is added in Task 4; the queue call is guarded until then). Access runs to `current_period_end` and then follows the normal grace, read-only and suspended steps.
- `owner_remove_card(p_tenant uuid) RETURNS text` (returns the authorization_code so the edge function can deactivate it at Paystack). Sets `removed_at` and `auto_renew=false`. Granted to `authenticated`, owner check inside.

- [ ] **Step 1: Write the failing test.** In `renewals_test.sh` (source `../promotions/lib.sh`, follow the `whole_shillings_test.sh` pattern), make a company on a monthly paid plan with one add-on, then check:
  - `as owner` → `my_subscription` gives a `total` equal to `fn_platform_rate` month plus `fn_platform_fee('card', ...)`.
  - `owner_set_auto_renew(true)` with no card raises 'Add a card first'.
  - Insert a card as service_role, then `owner_set_auto_renew(true)` works.
  - `as staff` → `my_subscription` raises.
  - `as owner` → `SELECT * FROM platform_saved_cards` gives permission denied.
  - `owner_cancel_subscription` sets `auto_renew=false` and `cancelled_at`.
  - `owner_remove_card` sets `removed_at`.
- [ ] **Step 2: Run it and see it fail:** `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh && bash supabase/tests/saas/renewals_test.sh`. Expected: function does not exist.
- [ ] **Step 3: Write the schema and functions above** in the migration.
- [ ] **Step 4: Rebuild and run.** Expected: all checks pass.
- [ ] **Step 5: Run `bash supabase/tests/permissions/permissions_test.sh`.** Expected: pass (the new table is deliberately not granted to authenticated; add it to the test's allow-list of server-only tables if it has one).

### Task 2: Scheduled changes (smaller plan, other cycle, fewer add-ons)

**Files:**
- Modify: `supabase/migrations/20261231037_subscription_renewals.sql`
- Modify: `supabase/tests/saas/renewals_test.sh`

**Interfaces:**
- `owner_schedule_change(p_tenant uuid, p_plan text, p_cycle text, p_addons text[]) RETURNS jsonb` (returns the new `my_subscription`). It refuses when:
  - the company has an agreed price ("Your price was agreed with us; ask us to change it");
  - the new day rate is higher than today's and the cycle is the same ("Use Upgrade for a bigger plan");
  - an add-on is not on the plan's list;
  - the company is over the new plan's limits: `count(businesses) > max_branches` or `fn_tenant_staff_used(tenant) > max_staff`. The message names both counts, e.g. "You have 4 branches; Starter allows 2. Close 2 first."

  A request equal to the current plan clears the schedule.
- `owner_undo_change(p_tenant uuid) RETURNS jsonb`: clears `next_*`.
- `fn_apply_scheduled_change(p_tenant uuid) RETURNS void` (internal):
  - When `next_plan_code IS NOT NULL` and `now() >= current_period_end`, it copies `next_*` into the live plan, cycle and add-on columns, then clears `next_*`.
  - It writes the change the same way the existing plan-change path does (check `request_plan_change` / `start_upgrade_checkout` for the history row they write, and reuse it).
  - It is called by `fn_next_bill`'s caller before pricing (Task 3), and by the owner's Pay now path.
- `start_upgrade_checkout` (latest in `20261231022`): when the upgrade is paid (in settle), clear `next_*`. Put this in `platform_settle_paystack` for kind `upgrade`, not in the start function, so an unpaid attempt keeps the schedule.

- [ ] **Step 1: Write the failing tests.** Check each of these:
  - Schedule fewer add-ons, then `my_subscription.scheduled` is set and `total` is the smaller price.
  - Schedule a bigger plan, same cycle: refused.
  - Schedule while over the branch limit: refused, and the message contains the counts.
  - An agreed-price tenant: refused.
  - `owner_undo_change` clears it.
  - Set `current_period_end` to the past, call `fn_apply_scheduled_change`: the plan and add-ons changed and `next_*` is NULL.
  - Schedule, then settle a paid upgrade checkout: `next_*` is NULL.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Write the functions.**
- [ ] **Step 4: Rebuild, run `renewals_test.sh` and `whole_shillings_test.sh`.** Expected: both pass.

### Task 3: Daily renewal job, auto-approve, retries

**Files:**
- Modify: `supabase/migrations/20261231037_subscription_renewals.sql`
- Modify: `supabase/tests/saas/renewals_test.sh`
- Modify: `supabase/tests/saas/platform_payments_test.sh` (its approval checks for kind `subscription` change)

**Interfaces:**
- `platform_start_attempt` gets new trailing params `p_auto boolean DEFAULT false, p_save_card boolean DEFAULT false`, stored on the checkout. Drop the old signature in the same file (`DROP FUNCTION IF EXISTS ...(uuid,text,text,text,uuid)`) and re-grant to service_role.
- `platform_settle_paystack`: in the latest body (`016`), `v_auto := c.kind IN ('signup','upgrade','subscription')`. For an auto subscription it also sets `renewal_failures=0` and sends `platform_payment_auto` exactly as signup does. Kinds `addon` and `maintenance` still wait for approval.
- `platform_attempt_failed`: when the checkout has `auto=true`, it increments `tenant_subscriptions.renewal_failures`, sets `last_renewal_attempt_at`, and queues `renewal_failed` with `{try: n, of: 4, pay_url}`.
- `run_subscription_renewals() RETURNS jsonb` (service_role only). For each tenant with `auto_renew`, a live card, a paid self-serve plan, and `cancelled_at IS NULL`:
  - `d := current_date - current_period_end::date` (Nairobi date).
  - Due when `d IN (0,1,3,5)`, `renewal_failures < 4` and no checkout today.
  - Call `fn_apply_scheduled_change`.
  - Insert the `platform_charges` row with `kind 'subscription'`, the price from `fn_next_bill`, and `renewal_period_start = current_period_end::date`, using `ON CONFLICT DO NOTHING` on the unique index (re-use the open charge if it already exists).
  - Then `net.http_post(project_url||'/functions/v1/platform-pay', headers Authorization Bearer service_role_key, body {action:'renew', charge_id})`.
  - Returns `{due, sent}`. When the period start moves (paid), `renewal_failures` is reset by settle.
- Cron: `cron.schedule('subscription-renewals', '0 5 * * *', $$SELECT public.run_subscription_renewals()$$)`, guarded the way `20261223001` line 1803 does it.
- Pay by hand in the grace days: the rechain moves `current_period_end`, so `d` is negative and the job skips. Nothing else is needed.

- [ ] **Step 1: Write the failing tests.** Stub `net.http_post` for the test DB (create a `net` schema stub function that records calls into a temp table, only if `net` is missing; check how `run_email_drain` tests handle it). Check:
  - A due tenant makes one charge and one recorded call.
  - A second run the same day makes nothing new.
  - A tenant paid 40 days ahead makes nothing.
  - A tenant with `auto_renew=false` makes nothing.
  - Settle the checkout as paid: approved without an admin, `current_period_end` moved one cycle, `balanced()`, the Paystack account moved by amount − fee, `renewal_failures=0`.
  - A failed auto attempt gives `renewal_failures=1` and one `renewal_failed` email row.
  - After 4 failures, no more calls.
  - Void the payment (existing void RPC): the date goes back.
  - A hand payment during grace, then the job runs: no call.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Write the changes.** Update `platform_payments_test.sh` so a Paystack subscription payment expects auto-approval, and an `addon` payment still expects waiting.
- [ ] **Step 4: Rebuild, then run `renewals_test.sh`, `platform_payments_test.sh`, `create_then_pay_test.sh` and `checkout_test.sh`.** Expected: all pass.

### Task 4: Emails in the database (fix reminders, new kinds)

**Files:**
- Modify: `supabase/migrations/20261231037_subscription_renewals.sql`
- Modify: `supabase/tests/saas/renewals_test.sh`

**Interfaces:**
- `run_email_schedules()` (latest `20261223001`):
  - `subscription_renewal_reminder` and `subscription_expired` now read `tenant_subscriptions.current_period_end`, not the frozen `paid_before` (the bug where companies paying in the app never got them).
  - The renewal reminder goes only to companies **without** auto-renew.
  - Add `auto_renew_upcoming` for companies with auto-renew: yearly 7 and 1 days before, monthly 3 and 1, with the payload `{due_on, total, card_last4, plan, addons}` from `fn_next_bill`.
  - Add `card_expiring` when the saved card expires before the next `due_on`, sent once a period.
  - Dedupe keys include the period date, so each reminder goes once.
- `email_kinds` rows (same column list as `20261231029` line 19, `ON CONFLICT (kind) DO UPDATE`): `auto_renew_upcoming`, `renewal_failed`, `subscription_cancelled`, `plan_change_scheduled`, `card_expiring`. Category billing, platform identity, mandatory true for `renewal_failed`.
- `owner_schedule_change` queues `plan_change_scheduled`. `owner_cancel_subscription` queues `subscription_cancelled` (remove the guard from Task 1).

- [ ] **Step 1: Write the failing tests.** Check:
  - A tenant with no auto-renew, 3 days before the date, gets one `subscription_renewal_reminder` row.
  - A tenant with auto-renew gets `auto_renew_upcoming` instead, with `total` in the payload.
  - Running twice gives no second row.
  - A card expiring before the due date gets `card_expiring`.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Write the changes.**
- [ ] **Step 4: Rebuild and run all `supabase/tests/saas/*.sh`.** Expected: all pass.

### Task 5: Edge functions: renew, save card, remove card

**Files:**
- Modify: `supabase/functions/platform-pay/index.ts` (actions `renew`, `remove_card`, and the `saveCard` flag on `start`)
- Modify: `supabase/functions/platform-pay/settle.ts` (`saveCardIfAsked`)
- Modify: `supabase/functions/platform-webhook/index.ts` (call `saveCardIfAsked` after settle)
- Modify: `supabase/functions/payment-sweep/index.ts` (same, where it settles platform references)
- Create: `supabase/tests/functions/platform_renew_test.ts`

**Interfaces:**
- `start` body adds `saveCard?: boolean`. It is passed as `p_save_card` to `platform_start_attempt`, and only for channel `card`.
- `renew` is service-role only: check that the bearer token equals `SUPABASE_SERVICE_ROLE_KEY`, otherwise 401. The body is `{action:'renew', charge_id}`. It reads the live card for the charge's tenant, takes `newReference()`, and calls `platform_start_attempt(charge, 'card', null, ref, null, p_auto => true)`. Then:
  - It calls `paystack(secret,'POST','/transaction/charge_authorization',{email, amount: toSubunits(checkout total), authorization_code, reference: ref, currency:'KES', metadata:{purpose:'platform', charge_id, renewal:true}})`.
  - `status === 'success'` → `settlePlatformReference` (the webhook may also come; settle is idempotent).
  - `failed`, `send_otp`, `pending`, an HTTP error or a thrown error → `platform_attempt_failed(ref, reason)`.
  - Returns `{status}`.
- `remove_card` (owner JWT) → `rpc('owner_remove_card')`, then `POST /customer/deactivate_authorization {authorization_code}`. A Paystack error is logged, not thrown (our side is already removed).
- `saveCardIfAsked(admin, reference, verifyData)`:
  - When the checkout has `save_card` and `verifyData.authorization?.reusable === true` and `channel === 'card'`, it upserts `platform_saved_cards` (it marks the old one removed first) and sets `auto_renew=true`.
  - When asked but not reusable, it sets `tenant_subscriptions.card_save_note = 'card_not_reusable'` so `my_subscription` can say so.
  - Have `settlePlatformReference` return the verify data so callers don't verify twice.

- [ ] **Step 1: Write the failing Deno tests** with Paystack mocked through a `fetch` stub (follow `guard_test.ts` for how the mock and env are set). Cases:
  - Success: one settle call.
  - Failed: `platform_attempt_failed` called.
  - `send_otp`: counted as failed.
  - No bearer token or a user token: 401.
  - `saveCardIfAsked` with reusable=false: no upsert.
  - Reusable: upsert with last4 and expiry.
- [ ] **Step 2: Run `deno test -A supabase/tests/functions/platform_renew_test.ts`.** Expected: fail.
- [ ] **Step 3: Write the code.**
- [ ] **Step 4: Run all of `deno test -A supabase/tests/functions/` and `deno check supabase/functions/platform-pay/index.ts supabase/functions/platform-webhook/index.ts supabase/functions/payment-sweep/index.ts`.** Expected: pass.

### Task 6: Email templates

**Files:**
- Modify: `supabase/functions/shared/email/templates/billing.ts`
- Modify: `supabase/functions/shared/email/types.ts`
- Modify: `supabase/functions/shared/email/samples.json`
- Modify: `supabase/tests/functions/email_render_test.ts`

**Interfaces:**
- New templates:
  - `auto_renew_upcoming`: "We'll renew {plan} on {due_on} for KSh {total} using the card ending {last4}". Buttons: Manage subscription.
  - `renewal_failed`: "We couldn't charge your card (try {try} of 4)". Button Pay now → `/?pay=renewal`.
  - `subscription_cancelled`.
  - `plan_change_scheduled`.
  - `card_expiring`.
- Amounts are formatted with the email money helper already used by `platform_payment_auto`.
- Update `subscription_renewal_reminder` to say "Pay now" with the `?pay=renewal` link.

- [ ] **Step 1: Add samples and render cases.** Run `deno test -A supabase/tests/functions/email_render_test.ts`. Expected: fail (no template).
- [ ] **Step 2: Write the templates.**
- [ ] **Step 3: Run again.** Expected: pass.

### Task 7: App screens

**Files:**
- Create: `src/utils/subscription.ts` (pure helpers: `describeNextBill`, `canScheduleChange`, `cardLabel`)
- Create: `src/test/subscriptionTests.ts`; register in `src/test/runTests.ts`
- Create: `src/components/plan/SubscriptionSection.tsx`, `src/components/plan/CancelSubscriptionSheet.tsx`
- Modify: `src/components/plan/PlanUsageCard.tsx` (render `SubscriptionSection` for the owner)
- Modify: `src/components/plan/PlanChooser.tsx` (smaller plan or fewer add-ons → `owner_schedule_change`; agreed price keeps `request_plan_change`)
- Modify: `src/components/plan/PayPlatformSheet.tsx` (tick box, new text replacing "Renewals are checked by us", opened by `?pay=renewal`)
- Modify: `src/components/checkout/CheckoutPanel.tsx` (pass `saveCard`)

**Interfaces:**
- `cardLabel({brand,last4,exp_month,exp_year})` returns `"Visa ending 4242, expires 08/28"`.
- `describeNextBill(sub)` returns:
  - `"Next bill KSh 3,150.00 on 12 Jan 2027"` (from `formatMoney`), or
  - `"No next bill: cancelled, access until 12 Jan 2027"`.
- `canScheduleChange(current, target)` mirrors the server rules (smaller day rate, other cycle, fewer add-ons). It is used only to label the button "From 12 Jan" vs "Upgrade now". The server decides.
- `SubscriptionSection` shows:
  - Next bill line.
  - `Switch` Auto-renew (calls `owner_set_auto_renew`; disabled with "Add a card first" when there's no card).
  - Card line with Remove card (`platform-pay` `remove_card`).
  - Scheduled-change line with Undo.
  - "This card can't be saved" notice.
  - Cancel subscription button opening `CancelSubscriptionSheet` (reason via `SearchableDropdown` of fixed reasons plus `Input` for other).
- PayPlatformSheet:
  - The `Checkbox` "Renew automatically with this card" is shown only for card, on by default when there's no saved card.
  - The text says the next bill is charged automatically when ticked, or that we'll remind them by email.
- Deep link: `?pay=renewal` on load opens PayPlatformSheet for the open renewal charge (or a new `owner_start_charge` for one unit), then removes the query string.

- [ ] **Step 1: Write the failing tests** in `subscriptionTests.ts` for the three helpers (money with 2 decimals, expiry month padded, cancelled wording, schedule vs upgrade label). Run `npm test`. Expected: fail.
- [ ] **Step 2: Write `src/utils/subscription.ts`.** Run `npm test`. Expected: pass.
- [ ] **Step 3: Build the components and wire them in.**
- [ ] **Step 4: Run `npx tsc --noEmit` and `npm test`.** Expected: no errors. Then run `npm run dev` against the test DB and check by hand:
  - The plan card shows the next bill.
  - The switch is disabled without a card.
  - Scheduling fewer add-ons shows the line with Undo.
  - The cancel sheet works.
  - `?pay=renewal` opens the sheet.

### Task 8: Console

**Files:**
- Modify: the console companies list and billing tab (find with `grep -rln "current_period_end" src/features/console src/components/console`)
- Modify: `supabase/migrations/20261231037_subscription_renewals.sql` (if the console list reads an RPC, add `auto_renew`, `next_charge_on`, `renewal_failures` to it)

**Interfaces:**
- The companies list gets two columns: Auto-renew (yes/no) and Next charge (date, or "Failed 2 of 4" in the warning colour).
- A Renewals view (a tab or filter on the billing page): due today, failed, cancelled, from a new `platform_renewals_overview()` RPC that checks `is_platform_admin()`.

- [ ] **Step 1: Add a DB test that a non-admin calling `platform_renewals_overview` raises, and an admin gets due and failed rows.** Run it and see it fail.
- [ ] **Step 2: Write the RPC and UI.** Run the test, `npx tsc --noEmit` and `npm test`. Expected: pass.

### Task 9: Documents and To finish

**Files:**
- Modify: `documentation/current/02*`, `03*`, `04*` (billing, server functions, operations: the cron job)
- Modify: `documentation/public/06*` (how renewal, cancelling and downgrades work; **no prices**)
- Modify: `docs/TO_FINISH.md` (newest at top)

- [ ] **Step 1: Search for the old behaviour:** `grep -rn "Renewals are checked\|paid_before\|request_plan_change\|approve" documentation/ README.md`. Rewrite each place from the code as it now is. Update the version line and date.
- [ ] **Step 2: Run `python3 documentation/tools/generate_reference.py`, `python3 documentation/tools/build_current_pdf.py` and `python3 documentation/tools/build_public_pdf.py`.** Expected: no errors, and the PDFs are updated.
- [ ] **Step 3: Write the To finish entry:**
  1. Apply on test: `npx supabase db push` (test project), then `bash scripts/check-live-grants.sh`.
  2. Deploy on test: `npx supabase functions deploy platform-pay platform-webhook payment-sweep --no-verify-jwt`, plus the email function that renders templates.
  3. **You:** pay for a test company with a Paystack test card, tick "Renew automatically". The plan card should then show "Visa ending 4081".
  4. In the SQL editor, set that company's `current_period_end` to today, then run `SELECT public.run_subscription_renewals();`. A "Paid online" email should arrive and the paid-up date should move one cycle.
  5. Repeat with the Paystack test card that fails. A "We couldn't charge your card (try 1 of 4)" email with Pay now should arrive.
  6. Promote to live after the test passes (`npm run promote`), then repeat step 1 on live.
- [ ] **Step 4: Run every check once more:** all of `supabase/tests/saas/*.sh`, the permissions test, `deno test -A supabase/tests/functions/`, `npx tsc --noEmit`, and `npm test`. Report the results as they are.
