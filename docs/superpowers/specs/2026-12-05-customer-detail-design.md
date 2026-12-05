# Customer detail screen rebuild (design)

Date: 2026-12-05. Status: choices made by the owner, plan in
`docs/superpowers/plans/2026-12-05-customer-detail-rebuild.md`.

## What is wrong today (`src/features/CustomersView.tsx`, 3,133 lines)

1. It opens on a hidden `money` tab (line 220). The tab bar only has Profile, Ledger and History.
   Money, Message and Invoice are reached only from the quick buttons, and you can't get back to them from the bar.
2. On phones, the Rewards, Referral and Regular-orders cards sit between the header and the tabs,
   so a quick button switches tab and then scrolls the page away.
3. Ledger and History show the same wallet/debt movements. The History summary repeats the header balances.
4. Profile is an edit form, so there is no quick read of who the customer is.
5. Delete and Erase sit under "Save changes".
6. Header balances use `toLocaleString` (no 2 decimals). There are raw `<input>`/`<textarea>`, and the pay methods are hand-made radio buttons.
7. Text sizes are mixed (10px chips and headings, bold muted text), and each tab has its own card style.
8. Dead state: the history search has no search box, and the group filter has no control (yet the list says "Try another search or group").
9. Once you scroll, the phone top bar shows only the name. Quick-button labels are 11px and "Pay / top up" wraps.

## Decisions (owner, 2026-12-05)

- **The page is for reading only.** Every action opens a bottom sheet (`FormSheet`) and the page stays put. No tabs.
- **Phone:** the sticky top bar shows the name plus Owes and Wallet. Quick actions open sheets. The side cards
  move below the actions. Action buttons are at least 44px tall with 13px labels and one-word names.
- **Cleanup:** Delete and Erase move to a ⋯ menu (same confirmations as today). One text scale and one card style.
  Dead filters are removed. Money uses `formatMoney`, boxes use `Input`/`NumberInput`, and choices use `Segmented`/`ChoiceGrid`.
- **Code:** split into `src/features/customers/`. Same services, RPC calls and permissions as today; no DB change.

## Page layout

Phone (one column, top to bottom):
1. Sticky bar: back, name, `Owes KSh x` (red when > 0), `Wallet KSh y`, ⋯ menu.
2. Who: avatar, tier, phone, account no., location, groups, notes (read only).
3. Actions: Call · Message · Pay · Invoice (4 equal buttons, 44px).
4. Activity: one timeline (sales, debt payments, wallet/ledger). The first 5 show, then "Show all" opens the filters
   (All / Sales / Payments / Wallet, and All time / 7 days / 30 days).
5. Invoices: the list, plus "Email statement".
6. Rewards, Referral, Regular orders.
7. Details: customer type, payment terms, delivery, notifications, points, tier. An "Edit" button opens the Edit sheet.

Wide (lg and up): a 2-column body. Left column: Actions, Activity, Invoices. Right column (20rem): Details, Rewards, Referral,
Regular orders. The sticky bar is shown at every size. On lg it has a close (X) instead of back.

Sheets: **Pay** (mode: Pay debt / Top up / Use wallet / Add to debt; amount; method; note), **Message**,
**Edit customer** (today's Profile form), **Invoice** (existing `InvoiceSheet`), **Statement** (existing
`EmailDocumentSheet`).

Text scale: page title 16px semibold; section heading 14px semibold; body 14px; secondary 12px muted, never bold;
nothing under 12px. Card: `rounded-2xl bg-app-card ring-1 ring-app-border p-4`.
