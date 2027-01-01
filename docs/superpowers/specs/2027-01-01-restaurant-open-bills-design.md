# Restaurant open bills (tabs) - design

Date: 2027-01-01. Status: design, not built.

## Why

Denso POS assumes order, pay, go. In a Kenyan restaurant people sit, order in rounds, eat for an
hour and pay at the end. Today the waiter has to remember what was served; after an hour things are
forgotten or mixed up, and the shop loses money. Walk-in diners have no account, and recording
them as debt is wrong (they pay in 40 minutes, they are not debtors).

Goal: **every round is recorded the moment it is served**, so the bill is complete when the table
asks to pay and the cashier never depends on memory.

## What exists today (checked in code)

- POS **Hold** (`src/stores/cartStore.ts` `holdSale`/`resumeHeld`, `HeldSale`) parks a cart in
  `localStorage` on one device only: no table, no waiter, invisible to other devices, lost if the
  device is cleared. Not fit for a table that eats for an hour. It stays as it is.
- A sale is paid with **one method** (`checkout(paymentMethod, ...)` in `cartStore.ts`, row in
  `transactions`). There is no split payment.
- `sales_orders` is a dated B2B order (confirmed/delivered/invoiced); not a table tab. Not reused.
- Thermal printing exists (`src/services/printer/EscPosGenerator.ts`, `PrinterService.ts`,
  `src/services/receipt/`).
- `shifts` are per employee (`employee_id`, `start_time`, `end_time`, `status`).
- Roles seeded: Manager, Cashier, Rider. There is no Waiter role.

## Decisions taken with the owner

1. **Who records:** both. Waiters add rounds from their own phones; the cashier can add at the till.
2. **Kitchen:** each new round prints a **kitchen slip** (table, items, waiter, time, no prices).
3. **Paying:** the bill can be **split between people**, by items or by amount.
4. **Split method: approach A** (below): each payer's share becomes its own normal sale, all linked
   to the bill.
5. **Customer bill printout:** printed when the table asks to pay, marked "BILL - not a receipt".

## Approaches considered for split payment

- **A. One sale per payer (chosen).** Each share is saved through the existing checkout, with its
  own method, payment code and receipt; all shares carry the bill's id. Sales, books
  (`acc_post_source`), `money_assets`, shift report, refunds and offline rules are untouched.
  Cost: the Sales Log shows 3 sales for a table of 3 payers (grouped under the bill).
- **B. One sale with several payments.** Tidier log, but every reader of a sale's payment method
  (books, money balances, shift report, refunds, payment-code trigger, offline outbox) would change.
  Rejected: large, risky change to live money code.
- (Reusing POS Hold or `sales_orders` was ruled out above.)

## Goals

- An **Open bills** list per branch, live on every device (waiter phones and the till).
- Open a bill with a label: table number or a description ("Man in red shirt"), plus the waiter.
- Add rounds at any time; each line stamps who added it and when.
- Kitchen slip printed per round.
- Print the customer bill any number of times.
- Pay in full or split (by items or by amount); each share = one normal sale; the bill closes when
  nothing is left to pay.
- The shop cannot end the day with bills silently open.

## Non-goals (for now)

- Kitchen display screen / "ready" status.
- Tips and service charge (not raised by the owner; can come later).
- Table map / floor plan, reservations.
- Online or website ordering into a bill.
- Changing POS Hold.

## Anti-goals (a failure even if it works)

- Money shown or counted for a bill before it is paid (breaks money rule 1/2).
- A line vanishing without a trace (the "I never gave them that" argument must be answerable).
- A bill that only one device can see.
- Staff forced to register a walk-in diner as a customer.

## Rules

**Money.** An open bill is not money. It posts nothing to the books and does not move
`money_assets`. Money moves only when a share is paid, through the existing sale path. No new
`acc_post_source` type is needed.

**Stock.** Comes off when each share's sale is saved (as today). My call: for a share paid by
amount (not by items), the items are assigned to sales so that the sum of the shares' sales equals
the bill exactly, and the last share carries whatever items are left. Every item of the bill ends up
in exactly one sale.

**Lines.** Adding is free for anyone with the permission. Removing a line or lowering its quantity
needs a reason and is logged with who and when (soft-delete, never a hard delete). Prices are taken
at the moment the line is added; a later price change does not alter an open bill.

**Split by items.** The cashier ticks the lines (or part quantities) one payer takes; that becomes
one sale.

**Split by amount.** The cashier types an amount (e.g. KSh 500.00). My call: the sale is saved with
items picked to match that amount where possible, otherwise as a part-payment line "Part of Table 4
bill" and the remaining items go to the last share. The builder decides the exact mechanism, but
the sum of all shares' sales must equal the bill total to the cent, and books must balance.

**Closing the day.** My call: a bill belongs to the branch, not to a shift. A waiter ending a shift
with open bills is asked to hand them to someone on shift. The **last shift of the day at the
branch** cannot close while bills are open; each must be paid, moved to a named customer's debt, or
written off with a reason (recorded as a loss through an existing record type).

**Alert.** A bill open longer than a set time (default 3 hours, my call) raises a notification to
the manager.

**Discounts, promo codes, points, VAT.** Apply per share at payment, exactly as for a normal sale.

## Printouts

Kitchen slip (per round, no prices):
```
  KITCHEN  Table 4
  12:42  Achieng
  2  Tea
  3  Mandazi
```

Customer bill (on demand, not a receipt):
```
      <BUSINESS NAME>
   BILL - not a receipt
  Table 4    Achieng
  2 Tea            100.00
  ...
  TOTAL      KSh 1,190.00
  Pay: <till / paybill from settings>
```

Receipt: one per share, as today, with a line "Table 4 bill" and the waiter's name.

## Permissions (new, enforced in DB and app)

- `bills.open` - open a bill and add lines (give to Cashier, Manager, and a new Waiter role).
- `bills.remove_line` - remove or reduce a line with a reason (Cashier, Manager).
- `bills.pay` - take payment / split (Cashier, Manager). Also needs `pos.create_sale`.
- `bills.write_off` - write off an unpaid bill (Manager).
- New seeded role **Waiter**: `bills.open`, `products.view`, `notifications.view` only.

## Data (builder decides final shape)

- `open_bills`: business, branch, label, waiter name/id, opened_by, opened_at, status
  (open/paid/written_off/moved_to_debt), closed_at, closed_by, close_reason.
- `open_bill_lines`: bill, product, qty (1 dp), unit price (2 dp), added_by, added_at,
  removed_at/by/reason, paid_in_transaction_id.
- `transactions.open_bill_id` to group shares.
- RLS with `has_permission`, GRANTs to `authenticated`, realtime on both tables.

## Screens

- POS: an **Open bills** button/list (like held sales), New bill, add rounds by picking a bill,
  Print bill, Pay / Split.
- Waiter phone: the same Open bills list and add-items flow, no payment.
- Sales Log: shares grouped under their bill.
- Home: my call - keep the sales count as is; no "tables served" figure in this change.

## Offline

Adding lines needs the server (bills are shared across devices). My call: while offline the app
says so and does not add lines; paying a share follows today's offline sale rules.

## Left to the builder

Exact table/RPC names, how split-by-amount maps to items, UI layout within the shared components
(`SearchableDropdown`, `NumberInput`, etc.), where the Waiter role appears in Roles, tests for books
(debits = credits, money balance moved by the paid amount only), docs and PDFs per the
documentation rule.
