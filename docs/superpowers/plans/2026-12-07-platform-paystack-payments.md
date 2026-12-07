# Platform Paystack payments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Native execution chosen by the owner ("plan and build without any other question").

**Goal:** Companies pay subscriptions, add-ons and maintenance to us through Paystack (M-Pesa STK push or card, fixed amounts, customer pays the fee); every payment posts to a platform ledger and waits for admin approval, with 12-hourly reminder emails.

**Architecture:** One `platform_charges` row says what is owed (fixed price). Paystack attempts settle into `platform_payments` (existing, void-only) through a service-role RPC; a trigger posts a balanced journal. Approval (`platform_approve_charge`) is the only thing that moves the paid-up date, approves an add-on request, or clears a maintenance due. Edge functions `platform-pay` (start) and `platform-webhook` (settle) talk to Paystack with `PLATFORM_PAYSTACK_SECRET_KEY`.

**Tech Stack:** Postgres/Supabase migrations + bash SQL tests, Deno edge functions, React/TS console (`src/features/console/`), email templates in `supabase/functions/shared/email/`.

**Spec:** docs/superpowers/specs/2026-12-07-platform-paystack-payments-design.md

## Global Constraints
- Money `numeric(14,2)`, shown with `formatMoney`; fee rates are not amounts (exempt).
- Channels: `mpesa` (STK push), `card`. Currency KES only. Amount set server-side, never from the client.
- Online payments need admin approval before anything is activated; admin-recorded cash/bank is approved on entry.
- Reminders: first 12 h after arrival, then every 12 h until approved or voided.
- Payments are void-only; ledger debits = credits; permissions in the DB (`fn_require_platform_admin`).
- New tables with RLS need explicit GRANTs; `scripts/check-live-grants.sh` after push.

## Review Focus
- Webhook replayed twice: one payment, one journal.
- Paystack reports a different amount/currency than the charge: refused, nothing recorded.
- Payment with no matching charge: lands Unlinked, no plan change, admin sees it.
- Approve before the charge is covered: refused.
- Void after approval: paid-up date and ledger reverse.

## Tasks
### Task 1: Database (migration 20261231012_platform_paystack_payments.sql)
Files: Create the migration; Test `supabase/tests/saas/platform_payments_test.sh`.
Produces: tables `platform_charges`, `platform_fee_rates`, `platform_accounts`, `platform_journal`, `platform_journal_lines`; columns on `platform_payments` (`charge_id, kind, provider, provider_fee, fee_charged, approved_at, approved_by, module_key, last_reminded_at`); RPCs `fn_platform_fee(channel, price)`, `platform_settle_paystack(...)`, `platform_create_charge(...)`, `platform_set_maintenance_due(...)`, `platform_approve_charge(charge, note)`, `platform_link_payment(payment, tenant, kind)`, `platform_fee_rate_save(...)`, `platform_ledger()`, `platform_waiting()`, `platform_remind_waiting()` + cron every 15 min.
- [ ] Write the test first (debits = credits, replay, unlinked/link, approve gate, void reverses, reminder timing).
- [ ] Implement the migration; run the test on `supabase_db_isms-seedtest`.
- [ ] Commit.

### Task 2: Emails
Add kinds `platform_payment_admin`, `platform_payment_reminder`, `subscription_payment_waiting`; templates in `templates/billing.ts`; samples; mailer mailbox group; trigger change so the receipt is sent on approval.

### Task 3: Edge functions
`platform-pay` (owner session: start M-Pesa STK or card checkout for a charge; returns status/url) and `platform-webhook` (signature, re-verify with Paystack, amount/currency check, `platform_settle_paystack`).

### Task 4: Console and owner screens
Money tab: Waiting for approval (Approve/Reject), Unlinked (link to company), Ledger, fee rates, maintenance due. Owner plan screen: Pay card (channel choice, phone, fixed total). Deep link `?console=approvals&payment=<id>`.

### Task 5: Docs and finish
`docs/TO_FINISH.md` item; run all DB suites, `npx tsc`, `npm test`.
