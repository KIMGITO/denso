# Business screen tabs and clear billing (design)

Date: 2026-12-13. Status: APPROVED by the owner 2026-12-13 ("we go"), with one rule added: figures in
aligned rows, clear dates, few words, on screens and in emails; screens as small as possible.

## Why
A company that had paid 12 months could pay again and again. Nothing listed what a payment bought, for
which dates, and there was no payment history. The Business screen was one long scroll.

## Business screen (tabs scroll sideways; opens on Overview)
| Tab | Content | Who |
|---|---|---|
| Overview | name, plan, status, paid to, next bill; bars for branches, team, storage | business.update |
| Plan | plan, price, paid to, renew, change plan, auto-renew, card, cancel; included modules folded | company owner |
| Add-ons | what you have (price, until, keep/stop); "Not in your plan" folded, tick several, total, pay | company owner |
| Payments | due now; history; each opens a breakdown and a PDF receipt | company owner |
| Settings | branches, branch name, profile, contacts, VAT, logo, colours | business.update |
| Support | messages to us, support access | Owner role |

## Billing rules
1. One due date. An add-on bought mid-period is charged for the days left only (today included).
2. Renewal = plan + add-ons at full price. Each add-on can be unticked; it then stops on the due date.
3. Upgrade: starts at once, keeps the due date, pays the difference for the days left.
4. Smaller plan / other cycle: from the due date, no refund (as 20261231037).
5. Set-up fee: once per company, never on an upgrade. The screen shows the server's lines only.
6. Renewing opens 30 days before the due date, 7 when the last payment bought a month or less. Past the
   due date it is always open. The Console can still record a payment at any time. This replaces
   "paying in advance still works" (2026-12-12). The server enforces it.
7. A renewal paid before the due date with a smaller plan or fewer add-ons: the change starts on the old
   due date (`next_change_on`), and can't be edited again until then.
8. Buying an add-on keeps a booked smaller plan and joins it.
9. "Request modules" goes. An approved old request joins the billed add-ons, not a free-for-ever list.
   Own branch name (per branch, no price set) stays with us.

## Records
- `platform_payments` gets `lines` (label, amount) and `addons`: what was paid for, fixed when paid.
  `period_from` / `period_to` are the first and last day covered (inclusive) for add-ons and upgrades too.
- Renewal charges carry `lines`, `addons`, `days` like the others; days come from the charge, not from a
  price that may have changed since.
- "Paid to" is always the last paid day (31 Dec); the next bill is the day after (1 Jan).
- Receipt = `fn_platform_receipt_doc`: one payload for the email, the attached PDF and the app's download.
  Lines, payment fee, total paid, dates covered. The email is queued at commit, once the dates are known.
- No new kind of money movement; `fn_platform_post` is unchanged.

## Approaches
- **A. Extend the payment records (chosen):** history, receipt, Console and ledger read one row.
- B. A separate invoices table: can drift from the books (money rule 2). Rejected.
- C. Restart the period on upgrade with a credit: needs credits in the books and moves the due date away
  from the add-ons. Rejected.

## Calls made while building
- Renewals now include VAT when the platform charges it, as first payments do (it is 0 today). Agreed
  prices are charged as agreed.
- Old renewals show "Add-ons not recorded".
- Receipts are downloaded through `platform-pay` (action `receipt`), drawn by the same code as the email.

## Plan
1. Migration `20261231040_clear_billing.sql` + `supabase/tests/saas/clear_billing_test.sh`.
2. `platform-pay` `receipt`; email wording with aligned rows.
3. App: `src/features/business/` tabs; remove PlanUsageCard, SubscriptionSection, ModulesSupportCard,
   PayPlatformSheet. Console payments show the same breakdown.
4. Types, unit tests, DB suites, browser look; documents and PDFs; To finish.
