# Platform payments through Paystack, platform ledger, admin emails (design)

Date: 2026-12-07. Status: APPROVED by owner 2026-12-07 (build without further questions).

## Intent
Companies pay us (the platform) for subscriptions, add-ons and maintenance. Online payment goes
through our own Paystack account and is automatic: no admin confirms it, no one types a paid-up
date. Admins can still record cash/bank payments by hand and link any payment to a company. Every
payment is in our books, moves the console figures, and sends the right emails.

## Goals
- Owner taps Pay on the plan screen, pays on Paystack, and is paid up with no human step.
- One record (`platform_payments`) drives the paid-up date, the console Money figures, the platform
  ledger and the emails (money rules 1 and 2).
- Payments kinds: subscription, add-on, maintenance.
- Payments that arrive with no company sit in an "Unlinked" list until an admin links them.
- Cash and bank recording stays, and posts to the same ledger.
- Emails: subscriber confirmation (exists, reused); new admin email: what was paid, by which company,
  actions to take (link it, approve the add-on request, or nothing).

## Revision (owner, 2026-12-07): STK push only, fixed amounts, admin approves first
This section overrides anything below that disagrees.
- **Online payment is an STK push** (Paystack mobile-money charge) to the phone number the owner
  enters. Two channels: **M-Pesa and Airtel Money**. Cards are dropped. The amount is set by the
  server and is never typed or changed by the customer.
- **Amounts must add up.** A plan, add-on or maintenance charge has a total due (price + processing
  fee when it is paid online). Each STK push asks for exactly the balance still due. If a push is
  partly settled or a second channel is used for the rest, payments accumulate. Nothing is
  activated until the **approved** payments cover the full total; until then the screen shows
  "KSh X of Y paid, KSh Z to go".
- **Admin approves first, always.** Even when the full amount arrived online, the plan, add-on or
  paid-up date does not change until a platform admin approves in the console (Money > Waiting for
  approval). The payment row and its ledger entry are created when the money arrives (money rule 1);
  approval is what moves the paid-up date and approves the module request. Rejecting = void with a
  reason (reverses the books).
- **Reminders.** A payment still waiting 12 hours after it arrived emails every platform admin, then
  again every 12 hours until someone approves or voids it (my call: 12 h repeat; a nightly-quiet
  cron already exists in `20261230002_quieter_cron.sql` to build on). Each email has an
  **Open in Denso** button that deep-links to that payment in Money > Waiting for approval, where
  the Approve and Reject actions are.
- New payment status: `received` -> `approved` (or voided). `fn_platform_rechain` counts only
  approved payments. The subscriber confirmation email says "received, waiting for approval" at
  arrival and sends the existing receipt on approval.
- Cash/bank recorded by an admin are approved on entry (the admin is the approver).

### Final channel decision (owner, 2026-12-07)
Two channels: **M-Pesa** (STK push via Paystack mobile-money charge) and **Card** (Paystack hosted
page, channels limited to card). Airtel is dropped. Either way the amount is fixed server-side on
initialize, so the customer cannot change it. Fee rates are per channel (mpesa, card). Reminders:
first at 12 h, then every 12 h. Manual recording still allows Cash, Bank, M-Pesa, Airtel.

## Paystack charges are paid by the customer (owner decision 2026-12-07)
- The price is what we receive. The checkout adds a processing fee on top, shown before they pay
  ("Plan KSh 6,000.00 + processing KSh 195.88 = KSh 6,195.88").
- The customer picks M-Pesa or Card in our screen first, because the fee differs by channel; the
  Paystack checkout is then limited to that channel (`channels` on initialize).
- Fee rates live in an editable `platform_fee_rates` table (channel, percent, flat, cap), never
  hardcoded. Charge = price / (1 - percent), plus flat, rounded up to the cent, so Paystack's cut
  leaves us the full price. Rates are set from the console and checked against Paystack's actual fee
  on every payment; a difference over KSh 1.00 raises an admin email "fee rate looks wrong".
- Paid-up date and add-on approval use the price only, never the fee.
- Manual payments (cash, bank) carry no fee.

## Non-goals
- No refunds through Paystack in this change (void reverses the ledger; returning the money is done in
  the Paystack dashboard and noted).
- No change to businesses' own Paystack (`card-payments`, per-business keys).
- No full accounting screens for the platform (see Approaches).

## Anti-goals
- A payment taken by Paystack with no row, or a row with no ledger entry.
- A paid-up date that moves from anything but a recorded, non-voided payment.
- The browser/app deciding the amount or that a payment succeeded.

## Constraints
- Money rules in CLAUDE.md: 2 decimals, debits = credits, void-only, books checked on a test DB.
- Permissions enforced in DB (`fn_require_platform_admin`), edge functions use `requirePermission`.
- New table with a policy needs its GRANT; run `scripts/check-live-grants.sh`.
- Shared components only (SearchableDropdown, NumberInput, Segmented, Input).

## Approaches considered
- **A. Pay in app, Paystack webhook settles, unlinked fallback (chosen).** Always automatic, company
  known from checkout metadata.
- B. Admin sends a payment link per company. Needs a person per payment. Rejected.
- C. Webhook only, admin matches every payment. Not automatic. Rejected.
- Books: **separate small platform ledger (chosen by owner)** over using a Denso company's full books.

## Design

### Data
- `platform_payments` gains: `kind` (`subscription|addon|maintenance`, default `subscription`),
  `provider` (`paystack|manual`), `provider_fee numeric(14,2)` (Paystack's actual fee), `fee_charged numeric(14,2)` (the surcharge the customer paid; `amount` stays the price), `module_key` (add-on), and method
  `Paystack` is stored as method `Card`/`M-Pesa` as Paystack reports (channel), reference = Paystack
  reference (unique index already exists). `tenant_id` and `request_id` both null is allowed only when
  `provider='paystack'` (unlinked); a new CHECK replaces the current one. `plan_code`/`billing_cycle`
  become nullable for unlinked and maintenance rows.
- `platform_checkouts` (id, tenant_id, kind, plan_code, cycle, module_key, amount, reference, status
  pending|paid|failed, created_by, created_at). Written only by `platform-pay`; the webhook matches
  on reference.
- `platform_accounts` (fixed list): Paystack balance, Cash, Bank, M-Pesa/Airtel, Subscription income,
  Add-on income, Maintenance income, Paystack fees, Refunds/voids, Unlinked receipts (holding).
- `platform_journal` (id, payment_id, posted_on, memo) + `platform_journal_lines` (journal_id,
  account, debit, credit). Trigger `fn_platform_post` on platform_payments insert and on void posts
  or reverses; a constraint trigger rejects a journal whose debits <> credits.

### Posting
- Paid by Paystack: Dr Paystack balance (charged amount minus Paystack's actual fee) + Dr Paystack fees (actual); Cr income by kind (price only) + Cr Fees recovered (charged minus price). Accounts list gains "Fees recovered".
- Cash/Bank/M-Pesa/Airtel recorded by hand: Dr that account; Cr income by kind.
- Unlinked: Cr Unlinked receipts (holding). Linking reclasses to income by kind (new journal).
- Void: reverse journal; Dr Refunds/voids line only if the owner marks money returned (note field).

### Flow online
1. App: Pay (plan, cycle or add-on or maintenance amount). Calls edge function `platform-pay`
   (permission: company owner of the tenant). It computes the amount server-side with
   `fn_platform_rate`, inserts `platform_checkouts`, calls Paystack initialize with its own secret
   (`PLATFORM_PAYSTACK_SECRET_KEY`), metadata = tenant, kind, plan, checkout id; returns the URL.
2. Owner pays on Paystack; app polls checkout status.
3. `platform-webhook` verifies HMAC-SHA512 signature, re-verifies the transaction with Paystack,
   checks amount and currency (KES) against the checkout, then calls service-role RPC
   `platform_settle_paystack(reference, ...)`, idempotent on reference. It inserts the payment, runs
   `fn_platform_rechain` (subscription only), and posts the journal. No checkout match = Unlinked row.
4. Triggers queue emails (below). Add-on kind: approves the pending module request for that module.

### Admin console (ConsoleMoney.tsx)
- Pay by Paystack status visible on each payment ("Paystack", fee, net).
- New "Unlinked" list with a company picker (SearchableDropdown) and kind; `platform_link_payment`
  (platform admin only; reference-unique, audited via `fn_platform_log`).
- Record manual payment gets a kind choice (subscription / add-on / maintenance); maintenance needs a
  company and a note and never moves the paid-up date.
- Small "Ledger" tab: account balances and journal list; totals must equal the Money figures.

### Emails
- Subscriber: `subscription_payment_received` already fires on insert; extend to add-on and maintenance
  wording and skip unlinked rows.
- Admin: new template `platform_payment_admin` to platform admins: company, kind, amount, method,
  new paid-up date, and a line of actions ("Link this payment", "Approve add-on request: <module>",
  or "No action needed"). Queued by the same trigger; unlinked rows always say "Link this payment".

## Decisions made by me (check these)
- Currency is KES only; other currencies are refused at the webhook.
- The actual fee is read from the verified transaction (`fees`) for the books; the surcharge charged to the customer comes from the editable rate table.
- Maintenance is a payment with no period. The admin sets an amount due for a company (a note and an
  amount); the owner sees it as "Amount due" on the plan screen and pays it through the same Pay
  button. Admin can also record it by hand.
- Void of a Paystack payment reverses books and paid-up date but cannot return the money.

## Left to the builder
Exact migration numbers (next free after 20261231010), table/column names above if clashes appear,
screen layouts, the `platform-webhook` rate limit and IP allow list (reuse `shared/guard.ts`),
tests: extend `supabase/tests/saas` with a payments/ledger test (debits = credits, paid-up date
moved by the same amount, Unlinked then linked, replayed webhook ignored).

## To finish (owner), to also go in docs/TO_FINISH.md
1. **You:** create the platform Paystack account; set secret `PLATFORM_PAYSTACK_SECRET_KEY`.
2. Apply the database change: `scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`.
3. Deploy `platform-pay` and `platform-webhook` (`--no-verify-jwt` for the webhook).
4. **You:** set the Paystack webhook URL to `<project>/functions/v1/platform-webhook`.
5. Pay a small amount with a test key: the company should show paid-up, both emails should arrive,
   and the Ledger tab should balance.
