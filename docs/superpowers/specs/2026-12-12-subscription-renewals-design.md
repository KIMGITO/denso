# Subscription renewals, auto-renew, add-on changes and cancelling (design)

Date: 2026-12-12. Status: APPROVED by the owner 2026-12-12, including the calls listed at the end
(call 1 confirmed by the owner: hand-paid online renewals switch on at once).

## Intent and why
Companies pay us for a plan plus add-ons, monthly or yearly. Today the app takes payments but does not
*manage* the subscription: nothing renews, the renewal reminder never reaches companies that paid in the
app, add-ons can only be dropped by asking us, and there is no "cancel". The owner wants paying customers
to stay paid up without effort, never be charged by surprise, and be able to change or stop their plan
themselves. Every movement stays one record in the platform books (money rules 1 to 3).

## What exists today (checked in code)
- Paying: `owner_start_charge` (1/3/6/12 months or 1/2 years) and `start_upgrade_checkout` (part-period
  difference for a bigger plan or new add-ons, switched on at once) in `20261231022_platform_whole_shillings.sql`;
  checkout through `platform-pay` (M-Pesa STK, card, wallet) and `platform-webhook`.
- Paid-up date: `fn_platform_rechain` chains approved subscription payments into
  `tenant_subscriptions.current_period_end` (`20261231016`). After it: grace 7 days, read-only 30, then
  suspended (`fn_tenant_plan`, `platform_settings.grace_days/read_only_days`).
- Renewals bought with `owner_start_charge` wait for admin approval (`platform-pay` design 2026-12-07).
- **Bug:** `run_email_schedules` (`20261223001_email_system.sql`) sends the 7-day/1-day reminder and the
  "plan ended" email from `tenant_subscriptions.paid_before`, a frozen legacy date that payments no longer
  update. Companies paying in the app never get them.
- No saved card, no Paystack `charge_authorization`, no scheduled change, no cancel.

## Goals
1. Card payers can turn on **auto-renew**: on the paid-up date we charge the saved card for one more cycle
   of the plan plus its add-ons at that moment, after telling them the amount by email.
2. M-Pesa payers (and card payers with auto-renew off) get reminders with a **Pay now** button that opens
   the payment sheet with the renewal amount ready (STK prompt or card).
3. Adding an add-on or a bigger plan mid-period keeps working as today (pay the difference, on at once);
   the next renewal includes it.
4. Dropping an add-on, moving to a smaller plan, or switching monthly/yearly is a **scheduled change**
   applied at the paid-up date, with no approval from us and no refund. It can be undone before the date.
5. **Cancel** turns auto-renew off and keeps access to the paid-up date; after that the existing grace,
   read-only and suspended steps apply. Nothing is deleted.
6. Paying in advance still works; nothing is charged while paid time remains.
7. The reminder bug is fixed.

## Non-goals
- No refunds or credits for unused time (owner's choice: downgrades wait for the paid-up date).
- No M-Pesa auto-debit. Paystack cannot reuse an M-Pesa authorization; M-Pesa Ratiba needs a Safaricom
  agreement. Ratiba can be added later as a second auto-renew method.
- Trial, manual (Free) and one-time (Perpetual) plans are unchanged: no auto-renew offered.
- Business books (`acc_post_source`) are not touched: these are payments to the platform, on the platform
  ledger.

## Anti-goals (a failure even if it works)
- Charging a card the owner did not agree to save, or charging an amount they were not told.
- Charging twice for the same period.
- A charge that moves money but not the paid-up date (or the reverse).
- A customer who paid falling into "Payment overdue" because something waits on us.

## Owner decisions (2026-12-12)
- Renewal: card auto-renew; M-Pesa by prompt with reminders.
- Automatic card renewals switch on at once when Paystack confirms the money; no admin approval. Admins
  get the existing "Paid online" email (`platform_payment_auto`) and can void it.
- A failed card charge is retried 3 times (day 1, 3 and 5 of the grace), with an email after each failure
  carrying a Pay now button. Auto-renew stays on for next time.
- Dropping add-ons and moving down take effect at the paid-up date. No refunds, no approval, undo allowed.

## Approaches
- **A. Our own renewal job (chosen, Claude's call: the owner left the how to us).** A daily job picks
  companies whose paid time ends, prices the next cycle with the existing `fn_platform_rate`, creates a
  normal `platform_charges` row and charges the saved card with Paystack `charge_authorization`. The money
  follows the existing route (checkout attempt, webhook, `platform_payments`, ledger trigger, rechain), so
  the books and the screens agree.
- **B. Paystack Subscriptions.** Paystack holds a plan with a fixed amount. Every add-on change or
  part-period upgrade means cancelling and recreating it on Paystack, it covers cards only, and it is a
  second record of who owes what that can drift from ours. Rejected.
- **C. Everyone pays by hand.** Fix the reminders and add Pay now only. Rejected by the owner: too many
  companies would lapse.

## Design

### What the owner sees (Business & branches, plan card)
```
Pro plan   Active   Paid until 14 Jan 2027
Next bill  KSh 6,000 + KSh 180 card fee on 14 Jan 2027
           Pro + Online store add-on
Auto-renew [on]  Visa ending 4242, expires 08/28   [Remove card]
Changes on 14 Jan: Online store add-on ends   [Undo]
[Pay us online]  [Change plan or add-ons]  [Cancel subscription]
```
- **Next bill** is computed by the server from the plan, cycle and add-ons that will apply on the date
  (scheduled change included) plus the card fee from `fn_platform_fee`, so it matches the charge.
- **Auto-renew** switch: on only when a reusable card is saved. Turning it off is the same as Cancel.
- **Cancel subscription:** confirm sheet ("You keep full access until 14 Jan 2027. After that: 7 days to pay,
  then read-only. Nothing is deleted."), optional reason, sends a confirmation email.
- Owner only, like the existing plan actions. Staff see the dates, no buttons.

### Saving a card
- The card checkout shows a tick box "Renew automatically with this card" (on by default only when the
  company has no saved card yet; Claude's call). The box's state goes in the charge metadata.
- When the payment settles, the webhook reads `authorization` from Paystack's verify answer. If the box was
  ticked and `authorization.reusable` is true, it saves the card; if not reusable, the owner is told
  "This card can't be charged automatically" and auto-renew stays off.
- New table `platform_saved_cards` (one active per company): tenant, `authorization_code`, Paystack
  customer email, brand, last 4, expiry month/year, `signature`, saved by, saved at, removed at. No select
  for `authenticated`; the owner reads brand/last 4/expiry through an RPC. Only the service role reads the
  code. (Card tokens are customer payment data, not our secrets: they stay in the database, not in
  `~/denso-secrets`.)
- Remove card: soft-remove the row, call Paystack `deactivate_authorization`, auto-renew off.
- Change card: tick the box on any card payment; the new card replaces the old one.

### Subscription columns (`tenant_subscriptions`)
- `auto_renew boolean NOT NULL DEFAULT false`
- `next_plan_code`, `next_billing_cycle`, `next_addons text[]`: the scheduled change, NULL when none.
- `cancelled_at`, `cancel_reason`: set by Cancel, cleared when auto-renew is turned on again.
- `renewal_failures integer`, `last_renewal_attempt_at`: for the retry schedule.

### Scheduled changes
- `owner_schedule_change(tenant, plan, cycle, addons)`: allowed only for a smaller-or-equal day rate, a cycle
  switch, or fewer add-ons (bigger ones keep using `start_upgrade_checkout`). Refused while the company uses
  more branches or team places than the new plan allows, with the message saying what to close first
  (Claude's call: a downgrade must never leave the company over its limits).
- `owner_undo_change(tenant)` clears it. Both are logged with `fn_platform_log` and send a short email.
- At the paid-up date the change is applied (plan, cycle, add-ons) before the renewal is priced. With no
  renewal paid it is still applied when the period ends, so read-only and later payments use the new plan.
- `request_plan_change` (admin approval) stays only for agreed-price companies.

### Renewal job
- `pg_cron` daily at 08:00 Nairobi calls `run_subscription_renewals()`. It applies scheduled changes and
  selects companies with `auto_renew`, a saved card, a monthly/annual cycle, no agreed one-time price, and
  a paid-up date that is today or passed by at most the grace days, on the retry days 0, 1, 3, 5.
- For each one it creates (or reuses) **one** `platform_charges` row of kind `subscription`, units 1, for
  that period; a unique index on (tenant, kind, period start) where kind = renewal stops double charges.
- It calls a new `platform-pay` action `renew` with the service-role key through `net.http_post` (the same
  pattern as the email drain). The action makes the `platform_checkouts` attempt (channel card, fee on top)
  and calls Paystack `POST /transaction/charge_authorization` with the saved code and the reference.
- Success comes back through the existing webhook and `platform_settle_paystack`. A renewal charge is
  marked auto-approved there (same as `signup`/`upgrade` today), so the rechain moves the paid-up date at
  once and `subscription_payment_received` (receipt) and `platform_payment_auto` (admin) are sent.
- Failure: `platform_attempt_failed`, `renewal_failures + 1`, email `renewal_failed` with the reason in
  plain words and a Pay now button. After the 4th failure (day 5) the email says no more automatic tries
  this period. If the owner pays by hand meanwhile, the charge is covered and retries stop.
- Paystack sometimes answers "pending" or asks for an OTP on `charge_authorization`; treat it as a failure
  for this try without charging again in the same run (the webhook still settles it if it goes through).

### Emails (new kinds in `shared/email/templates/billing.ts` and the email registry)
| Kind | When | Says |
|---|---|---|
| `subscription_renewal_reminder` (fixed) | 7 and 1 days before, auto-renew off | Amount due, Pay now |
| `auto_renew_upcoming` (new) | 7 days (yearly) / 3 days (monthly) and 1 day before | "We'll charge KSh X + fee to Visa 4242 on date", what's included, how to change or cancel |
| `renewal_failed` (new) | after each failed try | Reason, next try date, Pay now |
| `subscription_cancelled` (new) | on Cancel | Access until date, what happens after, turn back on |
| `plan_change_scheduled` (new) | on schedule/undo | What changes on the date, new next bill |
| `card_expiring` (new) | card expires before the next charge | Add a new card |
| `subscription_expired` (fixed) | day after the paid-up date, unpaid | as today |
The day-before email for card payers is the one the owner asked for. Reminder dates come from
`current_period_end` (Nairobi date), not `paid_before`. Dedupe keys include the period end.

### Pay now
`?pay=renewal` deep link opens `PayPlatformSheet` with a ready subscription charge for 1 cycle at the next
bill price, same as the reminder email. Renewals paid this way by Paystack (M-Pesa or card) also switch
on at once (Claude's call, see "Calls to check"). Manual cash/bank stays admin-recorded.

### Console
Companies list gets "Auto-renew" and "Next charge" columns; a Renewals view lists today's charges,
failures and cancelled companies. A void on an automatic renewal behaves as voids do today.

## Money check (money rules 2 to 4)
No new record type: a renewal is a `platform_charges` + `platform_checkouts` + `platform_payments` row
posted by the existing ledger trigger. Test on the test DB: debits = credits, Paystack balance moves by the
amount net of the fee, the paid-up date moves by exactly one cycle, a second run the same day charges
nothing, a void puts the date back.

## Tests
- DB suite `supabase/tests/saas/renewals_test.sh`: due selection and retry days, one charge per period,
  scheduled change applied before pricing, downgrade refused over limits, cancel stops renewals, reminders
  read `current_period_end`, saved card not readable by `authenticated`.
- Deno tests for `platform-pay` `renew` (Paystack mocked: success, failed, pending/OTP, not reusable).
- Email render test for the new kinds; app tests for the next-bill line.
- `permissions_test.sh` and `check-live-grants.sh` for the new table and RPCs.

## Documents to update in the same change
`documentation/current/02-user-guide.md`, `03-administration-guide.md`, `04-technical-documentation.md`,
`documentation/public/06-user-guide.md` (no prices), regenerate reference tables, rebuild PDFs, and a
To finish entry in `docs/TO_FINISH.md` (migration, `platform-pay` + `platform-webhook` deploy, a real
card renewal on Denso Test with Paystack test keys).

## Calls Claude made (owner to check)
1. M-Pesa renewals paid through Paystack (Pay now) also switch on at once, like card renewals. Today they
   wait for approval. Keeping approval for these only would leave the "paid but overdue" risk.
2. Card fee is added on top of automatic charges, as with every online payment today, and shown in the
   reminder.
3. "Renew automatically" box is on by default for the first card, off when a card is already saved.
4. A downgrade is refused while the company is over the new plan's branch or team limits.
5. Reminder days for card payers: 3 and 1 days before (monthly), 7 and 1 (yearly).
6. Charge time 08:00 Nairobi.

## Left to the builder
Migration numbering, RPC and column names, the exact unique index, how the job passes the service key
(existing `email-drain` vault pattern), the console layout.
