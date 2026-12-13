# Sale payment proof and lock: design

Date: 2026-12-13. Status: approved by the owner 2026-12-13.

## Why

Staff can use the till to collect money that is not for a sale, record a mobile money sale with
a code nobody checked, and change course after the customer has paid. The aim: every shilling
prompted or recorded belongs to one record, and a paid sale can't be altered except through a
tracked correction.

## Today

- Prompts can be sent from the header button, the Payment Prompts screen, G then M, and the
  customer's debt payment sheet (`TopBar.tsx`, `PaymentPromptView.tsx`, `PaySheet.tsx`).
- A typed M-Pesa, Airtel or bank code is checked for format and reuse only
  (`20261217001_sale_payment_proof.sql`). A code matching no payment is accepted.
- After a till prompt is paid, the cashier can still Hold, change method or edit the cart. Only a
  paid card blocks Hold. A held sale loses its code, so it can be prompted again.
- The database lets a holder of `orders.update` (Cashiers by default) change a saved sale's method
  and totals or remove it (`pol_transactions_update`). The screens don't offer this.

## Decisions (owner, 2026-12-13)

1. M-Pesa/Airtel: automatic proof first; a typed code only when nothing arrived, approved by a
   manager from their own phone.
2. Offline: a typed code is accepted, marked **Not confirmed**, and managers are told on sync.
3. Debt and deposit prompts: managers only.
4. Quick Sale is removed.
5. Paid but the sale can't go ahead: save it, then a manager uses Edit or Refund.

## What changes

### Prompts
- Remove the header button for everyone.
- Cashiers send prompts only from the till, for the sale being rung up.
- New permission `payments.prompt_debt` (Owner and Manager by default) controls the Payment
  Prompts screen, its menu item, shortcut and search entry, and the debt sheet's prompt button.
- `mpesa-payments`, `airtel-payments` and the Paystack prompt/link path refuse a non-till prompt
  without it. Website order and plan payments are unaffected.

### Proving a mobile money sale
In order:
1. A paid till prompt fills the code by itself.
2. The cashier picks a received, unused payment from the list under the code box.
3. Nothing arrived: the cashier types the code and taps **Ask manager**. Everyone with the new
   permission `payments.approve_code` (Owner and Manager) gets a ringing notification with the
   amount, code, cashier and branch, and taps Approve or Reject. The till waits.
- The database enforces this on save: a matching payment covering the amount, or an approval for
  that code and amount (used once), or the offline case.
- An approved or offline sale stays **Not confirmed** until the network's record arrives, and
  records who approved it. The mark shows in Sales Log.
- A user who holds `payments.approve_code` can save directly; their name is recorded.
- Bank: no automatic feed exists, so the typed reference stays as today.

### The lock at the till
- Starts when a prompt is sent, a code approval is requested, or money is confirmed (prompt,
  picked payment, card).
- While locked: cart, discounts, delivery, customer, method and code can't change. No Hold, Clear,
  second prompt or switching to a held sale. Linking the customer whose number was prompted is
  still allowed if it doesn't change the total.
- While only waiting: a failed, expired or rejected request unlocks. A late payment goes to
  Unclaimed as today.
- Once money is confirmed: the only action is **Save sale**. A failed save keeps the lock so it
  can be retried.
- The lock survives a reload, app restart, screen change and branch switch (stored with the cart,
  per branch).
- Cash is confirmed by pressing Save; nothing locks before that.

### After saving
- The database refuses direct changes to `payment_method`, `total`, `discount`, `tax`,
  `final_total`, `amount_paid` and `payment_ref`, and direct removal. Server functions that
  legitimately update these keep working.
- Corrections go through Sales Log → Edit or Refund (`refunds.create`, unchanged).

### Quick Sale
Remove the screen, menu and mobile bar entries, shortcuts, tour and search entries. Old links and
saved layouts fall back to POS. Held sales remain resumable in POS.

## Approaches considered

| Approach | Trade-off |
|---|---|
| Automatic first, approved fallback (chosen) | Stops invented codes; keeps selling when confirmations are late. Needs an approval step. |
| Automatic only | Strongest; no mobile money sales when confirmations are late or down. |
| Keep typing, flag afterwards | No friction; goods can still leave on a false code. |

## Builder's calls (correct me if wrong)

- A shop with no M-Pesa till confirmations in the last 60 days (the test `sale_payment_status`
  already uses) keeps typed codes without approval, marked as not checked. Otherwise every sale
  there would wait for a manager. Airtel follows the same rule (no completed Airtel record in 60 days).
- Offline is reported by the app itself, so someone could fake it. Every such sale is marked and
  reported to managers.
- Older installed app versions will get a clear error on an unproven code until updated.

## Not in this change

- Cashiers can still assign unclaimed till payments (`payments.verify`). Worth reviewing next.
- No new kind of money movement, so no new books source.

## Done when

- Database tests: invented code refused; matching payment accepted; approval used once; direct edit
  and removal of a saved sale refused; Edit and Refund still balance (debits = credits, money
  balance moves by the same amount); permission tests updated.
- Till tested in the browser: every locked control, including after a reload.
- User and administration guides, generated permission/screen tables and PDFs updated.
