# Denso POS Technical Documentation (TD)

Release v1.35.0 · Updated 2027-01-01 from the source code · For: developers and technical staff

> **Note:** The exact lists (every permission, every screen, every server function and every
> scheduled job) are generated from the code into [generated/](generated/). This document explains
> how the parts fit together, and points to those lists rather than copying them.

## 1. System overview

Denso POS (project name ISMS) is one system with several front ends over one database.

```
 Staff app (React)  ──┐                    ┌── Payment providers (Daraja, Airtel, Paystack, KRA eTIMS)
 Windows / Linux      │                    │
 (Tauri 2 shell)      ├─► Supabase ────────┼── Email provider (Resend, webhooks back in)
 Android (Capacitor)  │   Postgres 17 (RLS)│
 Web (same build)     │   Auth             ├── AI providers (through edge functions only)
                      │   Edge functions   │
 Customer website ────┘   (Deno)          └── Telegram (operator alerts)
 (React, prerendered)     pg_cron jobs
                          Storage (files)
```

- The **staff app** and the **customer website** are separate builds of React code in this repository
  (`src/` and `website/`). The desktop and Android apps wrap the staff build.
- **Supabase** holds all business data. Row-level security and the function `has_permission` decide
  every read and write. The app never holds a secret.
- **Edge functions** (`supabase/functions/`) do the work that needs a secret: payment providers, email,
  AI, and anything that must be checked on the server.
- **Cloudflare Workers** serve the web builds (blue-green deploys, see Section 11) and the private test
  downloads.
- **backup-runner/** takes the database backups off the main server.

**Guest orders, status links and pay confirmation** (not yet in a release). `shop-auth` action `guest` makes a
login with an alias email and `app_metadata.guest`. `online_orders.tracking_token` is read through
`order_status_by_token` and `find_order_status` (anonymous, rate limited); `claim_guest_orders` moves guest orders to
an account on proof (token or verified email). `customer-checkout` (`pay`) and `card-payments` (`order_start`) answer
401 `CONFIRM_NEEDED` through `shared/freshSignIn.ts`; the sheet confirms with `shop-auth` `reauth_google` (never creates a
login) or a password. `find_order_status` limits tries per network (`fn_request_network`) and in total. Nightly job
`guest-login-cleanup` (`run_guest_login_cleanup`) removes guest logins with no order or message after a day. Migration `20261231044_guest_orders_tracking.sql`.

**Idle sign-out** (not yet in a release). `src/services/idleSignOut.ts` keeps the last tap, click, key press or
scroll with the session id, and `authStore` signs out after 12 hours. The app reports use through
`touch_session()` (at most every 5 minutes) into `staff_sessions`; `session_is_live()` refuses a reported session
older than 12 hours and 5 minutes, the gap between reports, so the app always signs out first (`20261231043_idle_sessions.sql`), so sessions that never report (shoppers, older app
versions) are not affected. `requirePermission` answers 401 `session_revoked`, and `platform-pay` checks
`requireLiveSession`.

## 2. Repository layout

| Path | What it is |
|---|---|
| `src/` | Staff app: `app/` (shell, navigation, auth flow), `features/` (one folder or file per screen), `components/`, `services/` (server calls), `stores/` (Zustand state), `utils/` (permissions, screens, money, numbers) |
| `src/utils/permissions.ts` | Permission codes, role defaults, the checks the screens use |
| `src/utils/screens.ts` | Every screen, its group, permissions, plan module and search words |
| `src/stores/planStore.ts` | The company's plan and its modules (what the app shows) |
| `src/services/salesOutbox.ts` | Offline queue for sales |
| `website/` | Customer website: `src/` (pages, engine, SEO, store), `scripts/prerender.ts` |
| `supabase/migrations/` | Database changes, one file per change, named `YYYYMMDDNNN_name.sql`, applied in order |
| `supabase/functions/` | Edge functions. `shared/` holds helpers used by several (guard, mailer, Daraja inbox, books, Telegram) |
| `supabase/config.toml` | Function settings, including which functions skip the JWT check |
| `supabase/tests/` | Database and function tests, grouped by area (buying, email, marketing, numbers, payments, permissions, promotions, sales, ...) |
| `src-tauri/` | Desktop shell (Tauri 2) |
| `android/` | Android project (Capacitor 8) |
| `workers/` | Cloudflare Workers (test downloads, backup trigger) |
| `backup-runner/` | Backup job and restore tools |
| `scripts/` | Release, deploy, database push, checks and backup scripts |
| `docs/` | Operations and release documents. `docs/TO_FINISH.md` lists work not yet live |
| `documentation/` | This documentation |

## 3. The staff app

### 3.1 Stack

| Part | Version (package.json) |
|---|---|
| UI | React 19 |
| Build | Vite 6 |
| Styling | Tailwind CSS 4 |
| State | Zustand 5 |
| Server client | `@supabase/supabase-js` 2 |
| Desktop shell | Tauri 2 (`@tauri-apps/api` 2.12) |
| Android shell | Capacitor 8 |

### 3.2 How a screen is built

- Each screen is in `src/features/`. Its menu entry, group, permissions and search words are in
  `src/utils/screens.ts`. Navigation, global search and the guided tour all read that file, so they agree.
- A screen checks permissions with `hasRolePermission` (role defaults, then the company's saved
  overrides, then the member's own role as the database reports it through `my_permissions`).
- The app uses shared components for every control: `SearchableDropdown` for choices, `NumberInput` for
  numbers, `Input` for text, `Switch`, `Checkbox`, `Segmented` and `Choice`. Raw HTML controls are not used.
  `SearchableDropdown` shows a search box only from 10 choices (or with `allowCustom`). On a touch screen
  the box waits for a tap, so opening a list never brings up the keyboard. With a mouse
  (`(hover: hover) and (pointer: fine)`) it takes focus at once (not yet in a release).
- Rows of buttons, pills and tabs stay on one line and scroll sideways when they are wider than the
  screen, instead of wrapping onto more lines: the `scroll-row` class in `src/index.css` for hand-made
  rows, and `Segmented` / `GroupedTabs` (`src/components/shared/Choice.tsx`,
  `src/components/TabOptions.tsx`) with more than three options scroll at each label's full width
  instead of cutting labels short (not yet in a release).
- Screen layout (2027-01-01, not yet in a release): a screen with tabs opens straight on them, with no
  title block (Buying and Finance are the model), then any second-level pills, then its figures, then
  actions and the list. Screens that don't suit this (POS, Home, Settings, Assistant, the Website
  editor, plain lists) keep their own layout. `Tabs` in `src/components/TabOptions.tsx` has two looks:
  `bar`, the main tabs, equal parts filling the row (the same look as `GroupedTabs`' top row), and
  `pills` for a second level or a filter (the same as `GroupedTabs`' second row and `FilterChips`).
  Labels never wrap. When the parts don't fit, the row scrolls at the labels' width (grid tracks
  `minmax(max-content, 1fr)`). A chosen pill is dark (`bg-app-text`) and a chosen bar part is amber,
  on every screen. A count beside a label is `TabCount` (`src/components/shared/CountBadge.tsx`),
  amber everywhere. Figures use `StatGrid`/`StatTile` (`src/components/shared/StatTile.tsx`): a joined,
  compact grid where a lone last figure fills the row on phones and a figure below 0 shows red.
- A control made for one line never wraps its text (owner's rule, 2027-01-01, not yet in a release):
  `src/index.css` sets `white-space: nowrap` on buttons, tabs, segments, menu items and round pills
  that hold no paragraph or block (list rows and cards that are buttons still wrap). Where a label
  can't fit a small phone, an icon takes its place and the word stays in `aria-label` (Shift's
  Today button). Checked at 320 px and 360 px on every screen and tab.
- Money is shown with `formatMoney` from `src/utils/money.ts` and always has two decimal places. Quantities
  have at most one. These rules are in CLAUDE.md and are checked in review.
- Keyboard shortcuts come from one registry, so the keys, the `?` help and the search agree.

### 3.3 Data flow and realtime

- Reads and writes go through the Supabase client with the signed-in person's session. Row-level
  security decides what is returned.
- Changes made by other devices reach the screen through Supabase realtime, through `realtimeHub.ts`
  and `realtimeService.ts`.
- Own saves show at once (not in a release yet): after a write, the repository hands the saved row to
  every open list of that table with `echoChange(table, change)` (`repositories.ts`: products,
  customers, expenses, expense and product categories). A database-function write that returns no
  row re-reads what it changed (`ProductRepository.refreshRows` after `adjust_stock_manually`,
  `adjust_stock_bulk` and `restock_from_supplier`) or calls `echoChange(table)` so the list reloads.
  A row only reaches lists whose `column=eq.value` filter it matches. The live change that follows
  puts the same row in place again and changes nothing.
- Catching up (not in a release yet): changes made while a channel was away are not sent again.
  Every listener gets a catch-up change (`isResync(change)` is true) when its channel joins again,
  when the browser fires `online`, and when the app is back in view after 30 s or more hidden
  (`catchUpAll`, at most once per 3 s). Listeners that reload on any change need nothing new; one
  that reads the row checks `isResync` first (`subscribeToSchedules`, `usePlatformCheckout`).
  Channels outside the hub (team and role permissions in `authStore`, schedule reminders, KRA lines)
  reload through `onCatchUp`. Tests: `src/test/realtimeHubTests.ts`.
- A branch change is a full change of context. Any state that depends on the branch must be reset by
  `onBranchChange()` in `businessStore`.

### 3.4 Offline

- Sales are queued in `salesOutbox.ts` when the connection is down and sent when it returns. Each queued
  sale carries a `reference_id`, and the database refuses a second sale with the same reference, so a retry
  does not create a second sale.
- Credit (debt) and money movements are not queued. They need the server.
- A queued sale is not in the books until the server accepts it. The screen shows queued sales as waiting.
- Online or offline comes from `networkService.ts` only. It asks our own Supabase health address
  (5 s limit, one check at a time, an older answer never overwrites a newer one) and does not trust
  `navigator.onLine`. Any successful request marks the app online. While offline it re-checks after
  5 s, 10 s, then every 30 s.
- Start-up reads the saved sign-in from the device. If the data cannot load (3 tries), a signed-in
  person opens on the last saved view (`sessionSnapshot.ts`, removed at sign-out) and the app refreshes
  when the connection returns. A network failure never signs anyone out. This is built but not yet
  tried on a device.

### 3.5 Targets

| Target | Built from | Notes |
|---|---|---|
| Web | `vite build` | Served from Cloudflare |
| Windows | Tauri `.msi` and `.exe` | Built in CI on Windows; background removal uses native ONNX Runtime |
| Linux | Tauri `.deb` and `.AppImage` | Built in CI |
| Android | Capacitor, `android/` | Alarms are native AlarmManager alarms, so reminders ring offline |

### 3.6 Receipts and printing

Not yet in a release (2026-12-19), except where it says otherwise.

- **One layout.** `supabase/functions/shared/receipt/` holds the receipt code the app and the email server
  share: `content.ts` (a sale to what the receipt says, in the business's time zone), `layout.ts` (the
  lines, and `printerProfile`), `pdf.ts` (the PDF at the roll's width, black on white, QR drawn as squares;
  jsPDF and the QR maker are passed in), `settings.ts` (the saved settings, `integration_configurations`
  section `receipt`), `kra.ts`, `code128.ts`, `format.ts`. `format.ts` repeats the app's money, quantity,
  receipt-code and name rules for Deno; `src/test/receiptPrintTests.ts` checks they agree.
  `src/services/receipt/` re-exports them.
- **Printer profile.** Paper and characters per line give the font and head width: 58 mm 32 (font A,
  384 dots) or 42 (font B); 80 mm 48 (font A, 576), 42 (font A, 512) or 64 (font B, 576). Any other saved
  value reads as the standard one. `EscPosGenerator.ts` sends `ESC M` for the font and draws QR codes as
  `GS v 0` raster images the head's width across; with a cutter it ends with one `GS V 66 0` (feed to the
  cutter and cut), without one with `ESC d 4`.
- **Each printer's roll.** `PrinterTarget.paperWidth` / `charsPerLine` (kept on the device in
  `kkm_receipt_printers_v2`); `ReceiptService.forPrinter` lays the receipt out for it. Unset: the receipt
  settings' paper.
- **Cash drawer.** `ReceiptService.print(..., { openDrawer })`: only `POSView` passes it (`newSale`, the
  till's last sale), only for a cash sale with *Open the cash drawer* on, only on copy 1, and
  `ReceiptSheet` remembers the sale so a second print doesn't open it.
- **Transports** (`src/services/printer/PrinterService.ts`). Bluetooth (Android, `BluetoothSerialPlugin.java`):
  a failed send reconnects and sends that copy once more (the phone keeps a dead link after the printer is
  switched off); the search lists everything except devices whose Android class is computer, phone, audio,
  wearable, toy or health. Network: port 9100 (`NetworkPrinterPlugin.java`, `printer_send` in
  `src-tauri/src/lib.rs`). Installed printers (desktop): `src-tauri/src/system_printer.rs`,
  `printer_list_system` / `printer_send_system`; Windows through the spooler with the `RAW` data type
  (`windows-sys`), Linux and macOS through CUPS (`lpstat -e`, `lp -o raw`). Not yet built and run on
  Windows.
- **Emailed receipt.** `email-drain` attaches `receiptPaper.ts`'s PDF for an outbox row with `ref_type`
  `receipt`, reading the sale with `fn_receipt_paper(uuid)` (migration `20261231071`, service_role only);
  if that returns nothing it sends the A4 page from `shared/email/pdf.ts` as before.

## 4. Data

### 4.1 Database

- PostgreSQL 17 on Supabase. About 95 tables are created across the migrations. Tables relevant to
  the money model are listed in Section 6.
- Every table that holds business data has row-level security and is scoped by company (tenant) and
  branch. Writes check permissions in the database, not only in the app.
- A new table needs a policy **and** a `GRANT` to `authenticated`, or nobody can read it. This is the
  cause of the invoice-visibility fault fixed on 2026-11-18. The check is in `scripts/check-live-grants.sh`
  and `supabase/tests/permissions/permissions_test.sh`.
- People's names (`20261231018_first_last_names.sql`, released in v1.21.0): `users`, `customers`,
  `customer_accounts`, `employees`, `invitations` and `suppliers` (the contact person) have `first_name`
  (required) and `last_name` (optional). `name` stays and is always "First Last": trigger
  `trg_aa_person_names` builds it from the parts, or splits a name-only write (first word / the rest).
  Customers that are not individuals keep the whole name as the first name. Functions that took one
  name (`save_team_member`, `create_invitation`, `invite_supplier_user`, `merge_customers`,
  `update_my_profile`, `update_my_account`, `create_customer_account`, `platform_my_profile_save`) also
  take `p_first_name` / `p_last_name`; older callers still work. Forms use `PersonNameFields`
  (`src/components/shared/PersonNameFields.tsx`); test: `supabase/tests/names/first_last_names_test.sh`.
- Soft deletes (`deleted_at`) hide a row. A client that updates `deleted_at` can fail if the select policy
  hides deleted rows; use an RPC for that case.

### 4.2 Permission functions

| Function | Use |
|---|---|
| `has_permission(code)` | Used in RLS policies and in functions. Refuses locked modules as well as missing permissions |
| `my_permissions()` | The signed-in member's own permissions, read by the app |

The permission codes are listed in the [Permission reference](generated/permissions.md). The two sides
must agree: the app lists codes in `src/utils/permissions.ts`, the database checks the same codes.

### 4.3 Migrations

- Files are applied in name order. Never edit an applied migration; add a new one.
- Push with `scripts/db-push.sh`, which refuses destructive changes unless they are reviewed.
  `scripts/check-migrations.mjs` checks the files.
- A migration can be applied to the live database but stale (a draft). Compare the applied version
  before assuming a fix is live. The repair steps are in `docs/`.
- `supabase/migrations_archive/` and `supabase/repairs/` hold old and one-off scripts. Do not apply them to a new database.

### 4.4 Plans and modules

Plans are rows in `plans`. Each has a monthly and annual price, branch and team limits (`max_staff`; everyone registered counts, owner and riders included, only Support access does not, `fn_tenant_staff_used`, migration `20261231019`), storage, the
daily AI caps, and the list of modules it includes. A company's subscription is in `tenant_subscriptions`.
The app reads the company's plan through `planStore`; the database enforces the same limits with
triggers and `has_permission`. Plan prices and modules at the seed are in the Administration Guide,
Section 8.

A permission belongs to a module through a LIKE pattern in `module_permissions` (the app keeps the same
rows in `planStore.ts` `DEFAULT_PATTERNS`). Every add-on module needs at least one permission of its own,
or the owner can't give it to a role: `website.%` (online store) and `stock_report.%` were added in
migration `20261231021` (released in v1.24.0). Its test is `supabase/tests/saas/addon_permissions_test.sh`.

Platform prices and payments are whole shillings (migration `20261231022`, released in v1.24.0): the
pricing functions round each line, `fn_platform_fee` rounds up to a whole shilling,
`platform_start_attempt` refuses an amount with cents, and the trigger `fn_platform_whole_shillings`
refuses a new charge or payment attempt with cents. In the app, `roundShillings` (`src/utils/money.ts`)
does the same for the add-on and VAT previews. Test: `supabase/tests/saas/whole_shillings_test.sh`.

## 5. Permissions in three layers

| Layer | Where | What it does |
|---|---|---|
| Screens and buttons | `src/utils/permissions.ts`, `src/utils/screens.ts` | Hides what the person may not use. Not a security boundary |
| Database | `has_permission` in RLS and functions | The real boundary. Refuses reads and writes |
| Edge functions | `requirePermission` in `supabase/functions/shared/guard.ts` | Checks the caller's permission before a secret is used. Never checks a role name |

Rules set by the owner (CLAUDE.md): every permission the app checks is also enforced by the database; a
new table with a policy needs the matching grant; a role name is never used in a check.

## 6. Money model

### 6.1 One record, many views

Every money movement is one record: a sale, a refund, a void, a debt payment, a wallet top-up, a
supplier payment or bill, a rider's pay, petty cash, an expense, a transfer, a purchase. The record drives:

1. the money account balance (`money_assets`), which the Payments screen shows;
2. the books, through `acc_post_source(p_type, p_id)`, which posts a balanced double-entry journal
   (debits equal credits);
3. every figure that reads it: Home, Finance, the shift report, petty cash and the lists.

Since `20261231099` (not yet released; audit `docs/audits/INTEGRITY_AUDIT_2026-12-31.md`) the tables
that hold money and stock refuse writes sent straight to them by the app's key (`anon`,
`authenticated`) that would skip that chain: `fn_guard_direct_books_write` (runs as the caller, so the
server functions, which run as their owner, are not affected) refuses a stock number written into
`products`, a hard delete of an expense or of a product that `fn_delete_blockers` would stop, a new line on
a sale that already has lines from an earlier transaction (the till's retry onto a sale saved with no lines
still works), and any row written into `payments`, `inventory_adjustments` or `customer_ledger`.
`fn_guard_customer_balances` refuses a typed wallet or debt balance for every role and starts a new
customer at 0. Test: `supabase/tests/payments/books_agree_test.sh` measures four gaps after every
action (books money accounts vs `money_assets`, shelf count x cost vs books Stock, books receivable vs
customer debts, books wallets vs customer wallets).

Figures are never computed from a second source that could drift from the books.

### 6.2 Posting source types

`acc_post_source` posts by source type. The types found in the migrations are:

`sale`, `sales_delivery`, `sales_invoice`, `invoice_payment`, `payment`, `refund_payout`, `credit_note`,
`cledger`, `statement`, `expense`, `rider_pay`, `paystack_payout` (not yet in a release), `supplier_bill`, `supplier_payment`, `supplier_return`,
`purchase`, `purchase_receipt`, `stock_adj`, `transfer_out`, `transfer_in`, `transfer_close`, `quote`,
`suggestion`, `referral_reward`.

A new kind of money movement reuses one of these, or adds a new source type in the same change.

### 6.3 Rules that the code keeps

1. Every money movement has a record. Nothing is paid outside the app.
2. The books and on-screen figures come from the same record.
3. A money feature is not done until its books entry and balance change are checked on a test database:
   debits equal credits, and the balance moves by the same amount.
4. A money record is never edited. It is voided (soft-deleted, which reverses its balance and books) and
   recorded again. Edits that would break the link between linked records are blocked.
5. The person a payment goes to does not need an account. Their name is recorded so the payment can be traced.

### 6.4 Worked example: rider pay

Rider pay is spending on the day it is owed: books *Rider pay* against *We owe riders*, source `rider_pay`.
Paying the rider later is one `expenses` row with `rider_payment = true`. It moves money and clears the
debt, and it is never counted as spending a second time. Profit figures read `fn_spending()` on the server
or `spendingWithRiderPay()` in the app. Cash figures (shift report, petty cash, Payments balances) read the
raw expenses. Reference: migration `20261130004_rider_pay_bills.sql`. Paying by M-Pesa, Airtel Money or
Bank needs `p_payment_code` in `pay_rider`; it is stored in `expenses.payment_code` (unique per business
among live expenses) and refused when it is a sale's `payment_ref` (migration
`20261231107_rider_pay_code_cashier_view.sql`, not yet in a release; test
`supabase/tests/payments/rider_pay_test.sh`).

Stock lost or found (counts and write-offs, source `stock_adj`) posts to the *Stock losses & count
differences* account (`system_key = 'stock_loss'`). The after-spending figure on the Finance summary (`get_finance_report`,
field `profit.stockLost`) and on Home (`get_stock_losses`, `src/features/home/metrics.ts`) reads that
account, so both agree with Profit & loss. Reference: migration `20261231069_profit_counts_stock_loss.sql`
(not yet in a release); test `supabase/tests/sales/profit_stock_loss_test.sh`.

Profit shown on Home and Finance is sales minus cost of goods only (`profit = sales - cost` in
`src/features/home/metrics.ts`; `profit.gross` in `FinanceView.tsx`). Expenses, points used and stock
lost come off a separate **After spending** figure (`afterSpending`; Finance `profit.net` and
`daily[].profit`). Tests: `src/test/runTests.ts` (Home figures), `src/test/homeStockLossTests.ts`.
Not yet in a release.

### 6.5 Money integrity

Migration `20261224003_money_integrity.sql` carries the fixes for the money-integrity findings of 2026-12-03.
The findings and their cause are written up in [docs/audits/STOCK_BOOKS_AUDIT_2026-12-05.md](../../docs/audits/STOCK_BOOKS_AUDIT_2026-12-05.md)
(stock and books) and the money-integrity review. Tests for payments are in `supabase/tests/payments/`.

## 7. Payments and external services

| Service | Edge functions | Notes |
|---|---|---|
| M-Pesa (Daraja) | `mpesa-payments` (staff), `mpesa-webhook` (STK callback), `till-callback` (customer till payments), `payment-sweep` (checks stuck prompts every 2 minutes) | Each company's own Daraja app. Callbacks carry a secret token in the URL, because Safaricom cannot send a Supabase JWT. Callbacks are stored before processing (`darajaInbox.ts`). When the callback is late, Safaricom's status query settles the prompt (`mpesa-payments/settle.ts`): paid after 60 s; "cancelled by user" (1032) or "phone unreachable" (1037) at once; any other failure after 180 s. The till screen reads the prompt every 3 s and asks Safaricom from 25 s, then every 15 s (`TillPromptPanel.tsx`). |
| Airtel Money | `airtel-payments`, `airtel-callback` | Callback carries the company's own token |
| Paystack (cards, links, prompts) | `card-payments`, `card-webhook`, `mpesa-payments/paystackPrompt.ts`, `payment-sweep` | The amount is confirmed with Paystack, not taken from the request. Prompts, links, fees and payouts: section 7.1 |
| Customer payments | `customer-checkout` | Signed-in customers pay their own orders |
| Payments to the platform | `platform-pay` (start, status, cancel; `renew` with the service key and `remove_card` since `20261231037`, not yet released: `renew.ts` charges a saved Paystack authorization with `/transaction/charge_authorization`, `saveCardIfAsked` in `settle.ts` keeps a reusable card after a paid checkout that asked for it), `platform-webhook`, `payment-sweep` (settles or closes waiting ones every 2 minutes; `run_payment_sweep` wakes for them since `20261231032`) | The platform's own Paystack key. Amounts come from the server (`start_company_checkout`, `start_upgrade_checkout`). One payment stays open 15 min (M-Pesa) or 30 min (card), `fn_platform_attempt_window`. Paystack calls the webhook only when money arrives, never for a cancelled prompt, so the checkout screen asks `platform-pay` status every 5 s (M-Pesa) or 10 s (card) and when it comes back to the front, as well as following `platform_checkouts` through Realtime (`usePlatformCheckout.ts`); the owner can read only their own rows. A failed attempt records `failed_at` and Paystack's `failure_reason`, which the screen shows. Waiting shows **Refresh payment** (amber; "I have paid" up to v1.26.1) and **Cancel** (red); a cancel asks Paystack first, then goes back to the ways to pay (`20261231032`, not yet released). The M-Pesa prompt call waits up to 60 s; if Paystack does not answer, the payment keeps waiting instead of failing. Unpaid companies: `run_unpaid_company_cleanup` emails on day 2, 5 and 7 and deletes after day 7 with the unused sign-in, never a company that started on a trial (`20261231033`, not yet released; was 30 days) (`fn_remove_unused_login`). Late renewals: `fn_platform_rechain` starts the new period at the later of the due date and the payment day less `grace_days`. Migration `20261231016`, not yet released. Coming back from Paystack (`20261231053`, not yet released): `returnAddress.ts` builds `callback_url` and `metadata.cancel_action` from `place` (web: the same address on the same site; android and desktop: `<app_url>/pay-return`, `PayReturnPage.tsx`, which opens the phone app by `custom_url_scheme`). `pay_back` in the address only says whether Cancel was pressed; the result always comes from `platform-pay` `status` or `cancel`. `payPage.ts` opens the page (same tab, Custom Tab through `PayPagePlugin.java`, or the computer's browser) and brings the app back (`focus_window` on the computer). `payReturn.ts` keeps a note of the open payment on the device for 24 hours and `PaymentResultSheet.tsx` shows its result once, only to the person and branch that started it. Paystack answers `abandoned` while its page is open or after a refused card, so `verifyOutcome` in `settle.ts` counts that as waiting until the 30 minutes end |
| Subscription renewals | `run_subscription_renewals` (pg_cron `subscription-renewals`, `0 5 * * *`) → `fn_renewal_dispatch` → `platform-pay` `renew` | One renewal charge per period (`platform_charges.renewal_period_start`, unique index `platform_charges_one_renewal`); automatic attempts are `platform_checkouts.auto`. Tries on days 0, 1, 3, 5 after `current_period_end`, at most one a day, 4 a period (`tenant_subscriptions.renewal_failures`, counted by `platform_attempt_failed`). Any Paystack answer other than `success` (declined, `send_otp`, `pending`, no answer) is a failed try. `platform_settle_paystack` approves `subscription` charges at once and re-chains the paid-up date; a paid upgrade clears a booked change (new add-ons join it, `20261231042`). Next bill: `fn_next_bill` (one cycle at `fn_platform_rate`, card fee from `fn_platform_fee`). Owner RPCs: `my_subscription`, `owner_set_auto_renew`, `owner_cancel_subscription`, `owner_remove_card`, `owner_schedule_change`, `owner_undo_change`; console: `platform_renewals_overview`. Emails: `auto_renew_upcoming`, `renewal_failed`, `subscription_cancelled`, `plan_change_scheduled`, `card_expiring`. Without Vault (test databases) the job only logs `renewal_sent`. Tests: `supabase/tests/saas/renewals_test.sh`, `supabase/tests/functions/platform_renew_test.ts`. Migration `20261231037`, not yet released |
| Plan changes, receipts and payment history | `platform-pay` (`receipt`: the PDF of one payment, drawn by `shared/email/pdf.ts`) | `fn_change_quote` prices every change: `addons` (each new add-on for the days left), `upgrade` (new price less the unused part, same due date), `switch` (other cycle: a full period from today less the unused part), `start` (nothing paid ahead), `none` (book it). Used by `start_upgrade_checkout` and `owner_quote_change`. Renewals: `fn_renewal_quote`, `owner_quote_renewal`, `owner_start_renewal` (`p_addons` = the add-ons to keep); the older `owner_start_charge` goes through it. Charges carry `lines`, `addons`, `days`, `covers_from`, `covers_to`; `platform_settle_paystack` copies them to `platform_payments`. A renewal paid early with another choice sets `tenant_subscriptions.next_change_on`; `fn_apply_scheduled_change` starts it then. `fn_platform_rechain` places only payments that buy days. History: `owner_payments`. Receipt: `fn_platform_receipt_doc`, the one payload for the email, its PDF and the download (`owner_payment_receipt`). `trg_email_platform_payment` is a deferred constraint trigger, so the receipt email is queued at commit, when the dates are known. Screens: `src/features/business/`. Tests: `supabase/tests/saas/clear_billing_test.sh`. Migration `20261231042`, not yet released |
| Public plans data (denso.co.ke) | none (the website Worker calls `get_public_plans`, cached 5 minutes) | `get_public_plans` returns each plan's prices, limits, modules and `suggested` flag, the add-on prices, the trial, and `grace_days` / `read_only_days`. The home and plans pages (`website/worker/homePage.ts`, `plansPage.ts`) share plan cards, add-on cards and the tick-and-cross table from `website/worker/planCards.ts`; no price or plan name is typed into the pages. The Console sets the suggested plan with `platform_set_suggested_plan` (one at most, platform admins only). Migration `20261231017`, not yet released |
| Platform pages after the 2026-12-29 review | none (Worker routes `/`, `/plans`, `/restaurants`, `/contact` in `website/worker/index.ts`) | Pages are titled for search (POS, M-Pesa, eTIMS, Kenya) and named "Denso POS" (`brandName`). The home page tells one day at Mama Ciku's Kitchen with screens drawn in HTML (`homeScreens.ts`, made-up figures) and ends with a trial and WhatsApp invitation; add-on fees are only on `/plans`. `restaurantPage.ts` says plainly that there are no table numbers or kitchen tickets. `contactPage.ts` and the footer read `get_platform_site`, which now returns `whatsapp`, `phone`, `email` (support email) and `location` (migration `20261231073`). `kraText` in `planCards.ts` states the KRA position from the code: a monthly KRA file in every plan, and the KRA eTIMS automatic add-on through DigiTax; an add-on in no plan shows "Add-on" in the table, not crosses. The sitemap adds `/restaurants` and `/contact`. The module `production` is renamed "Recipes and ingredients" (the screen itself is "Recipes" since the Ingredients section, not yet released). Not yet released |
| Platform pages redesign (2026-12-30) | none (Worker routes `/`, `/plans`, `/help`, `/online-shop`, `/contact`, and `BUSINESS_PATHS` from `website/worker/businessPages.ts`: `/retail-shops`, `/supermarkets`, `/beauty-shops`, `/hardware-shops`, `/fashion-shops`, `/electronics-shops`, `/milk-bars`, `/restaurants`, `/chemists`; `/dukas` redirects to `/retail-shops`) | Each page is a copy of the owner's mock-ups for computer (from 1200 px), tablet (700-1199 px) and phone (below 700 px), without the mock-ups' pill badges and heading underlines. Typeface Inter (`website/public/fonts/inter-*.woff`, SIL Open Font License), declared in `PLATFORM_FONTS`. `platformLayout.ts` holds the green header (`GREEN_HEADER`) and the white one (`WHITE_HEADER`, or one per business page) and the dark green footer (brand, short line and contact details, then Product, For business, Company and Legal columns, then a copyright line). Small pictures are colour vector drawings with nothing behind them (`spot()` in `website/worker/platformSpots.ts`, inline SVG); line icons remain only for arrows, chevrons and the menu button. The page text has no long dashes (a test in `src/test/platformPagesTests.ts` checks every page). The header stays at the top of the window (`position: sticky`); `website/public/platform/header.js` (the pages' only script, loaded with `defer`; the Content-Security-Policy allows only `'self'`) slides it away while the reader scrolls down and brings it back as soon as they scroll up, and keeps it shown at the top of the page, while its menu is open and while it has the keyboard focus. Without the script the header simply stays. Not yet released. Home (`homePage.ts`): heading, trial button, an example till card labelled EXAMPLE (amounts add up, 2 decimals) and the four kinds of business. Plans (`plansPage.ts`, `planCards.ts`): the plan cards only; while the trial is on every card says **Start free trial**, otherwise **Choose <plan>**; the suggested plan is the green card labelled "Suggested". The add-on cards, comparison table and the KRA and late-payment notes are no longer shown on `/plans` (`featureRows` is kept). Questions (`helpPage.ts`): a plain list with a line between questions (no cards), six answers from `get_public_plans` (prices, KRA file, `grace_days`), also as FAQ structured data. Online shop (`onlineShopPage.ts`) and the business pages: the mock-ups' scenes, cut into `website/public/platform/art/*.webp` by `website/scripts/cut-platform-art.py` (background removed or edges faded, the mock-ups' own logo painted out); the small info cards on them are page text. Contact (`contactPage.ts`), the shop list (`directoryPage.ts`) and the Terms, Privacy and License pages (`website/src/legalPages.ts`) use the same cream, type and green (`.pg` and `closingBand()` in `platformLayout.ts`). Shop (was duka), milk bar and chemist were drawn for computers only, so their tablet and phone layouts follow the restaurant's. Since 2026-12-31 (owner: lead with what the app solves, every kind of business, "shops" not "dukas"): the home page title is "POS, Online Shop and Books for Kenyan Businesses" and its description leads with the online shop; the home page and every business page end with the problems-solved cards from `website/worker/solves.ts` (online shop with no extra website first, then stock, books, customers, orders, promotions, adverts; each names the code that proves it, no plan is named since the online shop and books are Pro Plus or add-ons); supermarkets, beauty, hardware, clothes and shoes, and phones and electronics pages use the `plain` look (one layout for every size) with stand-in pictures (`basket`, `stall`) until their own are drawn; `/features` lists the online shop first and adds books, customers, orders, promotions and adverts; `/plans` adds one value line (till, online shop and books in one app, on one bill) and names no other product's prices. The shop list `/shops` stays opt-in per shop and off until the Console turns it on. The chemist pictures show "Near expiry" labels as drawn in the mock-up; the app records a shelf life in days per product but has no expiry alerts. The business pages and `/features` described here were rebuilt the same day: see "Selling pages rebuilt". Not yet released |
| Recipes and units (2026-12-29) | `production.create`, `production.update`; `products.update` for `change_product_unit` | Units: one list in `src/utils/units.ts` and `fn_unit_info` (a test checks both match); `fn_convert_qty` converts within a kind (mass, volume, length, dozen/piece) and refuses across kinds. Triggers on `bom_ingredients` and `bill_of_materials` refuse a unit that doesn't convert to the product's. `fn_create_production_batch` takes each line x (made / yield), in the ingredient's stock unit, writes the waste as its own `Production Waste` row (posted to stock losses by `acc_post_source` `stock_adj`), refuses an amount that rounds more than 5% at one decimal, and stores the used ingredients' value in `production_batches.ingredient_cost`. `fn_production_add_output` (from create when Completed, and from `fn_complete_production_batch`) adds the output in the product's unit and sets its cost to the weighted average, so sales keep the books' Stock equal to the shelf. `src/utils/recipes.ts` `batchNeed` does the same sums for the screen. Picker: `src/components/shared/UnitInput.tsx` on `SearchableDropdown` with `allowCustom`. Test: `supabase/tests/production/recipe_units_test.sh`, `src/test/unitsTests.ts`. Migration `20261231074`, since v1.33.0 |
| Selling pages (2026-12-31) | none (Worker routes in `PLATFORM_ROUTES`, `website/worker/platformLayout.ts`) | `/features` (`featuresPage.ts`): one line per feature in `FEATURES`, each with a `proof` naming the code that backs it; no prices. `/download` (`downloadPage.ts`): three start steps and installer buttons read from the release list `latest.json` (`RELEASE_LIST_URL`) through the edge cache (`edgeCached` in `website/worker/index.ts`, 300 s, 4 s timeout); only files under `KIMGITO/denso-release` get a button, the browser button is always there. Home and the four business pages carry the owner's selling words; their descriptions no longer state prices (only `/plans` does) and add the trial only while it is on. Terms, Privacy and License are `noindex` and out of the sitemap (still in every footer), so search engines show a selling page for the name. The sitemap (`platformSitemap`) gives each page a `<lastmod>` from `PAGE_UPDATED`. Each sitemap page has its own 1200 x 630 PNG link preview (`SHARE_PICTURES`, drawn by `npx tsx scripts/platform-share-images.ts` into `website/public/share/`; the test checks size and under 300 KB for WhatsApp); legal pages keep `og-image.png`. Menu and footer "Features" links go to `/features`. Tests: `src/test/platformPagesTests.ts`. The business pages and `/features` described here were rebuilt the same day: see "Selling pages rebuilt". Not yet released |
| Selling pages rebuilt (2026-12-31, second round) | none (Worker routes `/features` and `BUSINESS_PATHS`) | `/features` (`featuresPage.ts`) and the nine business pages (`businessPages.ts`) share one layout, `sellingPageHtml` in `website/worker/sellingLayout.ts`: a heading with the page's picture, then one section per selling point (the search name, a heading saying what it does, two paragraphs, three to six facts, a picture), the other kinds of business as plain links, questions (also FAQ and breadcrumb structured data, and `featureList` in the SoftwareApplication data from `platformHead`), and a closing picture with the trial button. No boxed cards and no dot separators (owner); the business pages no longer use the mock-up "a day in your shop" layouts or the problems-solved cards, which on the home page (`solves.ts`) are now plain entries with a line above each. Each section names the code that proves it (`proof`); chemists say shelf life is recorded but not warned about, restaurants say there is no table plan. The features page shows cart reminder and back-in-stock emails and the KRA eTIMS add-on as features (owner's choice); the emails are not yet in a release. Pictures: the owner's drawings `website/public/platform/art/f-*.webp`, prepared by `website/scripts/prepare-feature-art.py` (two image-tool mistakes painted over, the light background joined to the edge cut out, a rounded fade); the mock-ups' heroes are faded on the page with a CSS mask (`soft`). The free trial: `trialDays`, `trialLabel` and `trialSentence` in `platformLayout.ts` show the days the Console set ("1 Day", "4 Days") and no trial words when the trial is off or 0 days, on every page and plan card. Narrow-tablet layouts (700 to 1039 px) for Home, Questions and Online shop go to one column, the legal page tabs wrap instead of scrolling sideways, and no text leaves its box from 320 to 1920 px (checked in a browser). Business pages, third round (2026-12-31): every business page except Shops and mini-marts shows its own kind of shop (34 pictures such as `milk-selling`, `chem-till`, `fashion-hero`, `electronics-stock`, from the same script), and no title, label, sentence, point or picture description is shared between business pages (the shared offline, closing, online and books sections were written again for each business; a test checks it). Only the closing-report and books pictures, which show no products, appear on more than one page. Tests: `src/test/platformPagesTests.ts`. Not yet released |
| Website findability (2026-12-29) | none | `withoutTrailingSlash` (`website/worker/hosts.ts`) makes the Worker answer 301 to the same path without its end slashes (after the legal-page routes, before the host lookup), so `/plans/` no longer 404s and `/shop/` is not a second address. `feedbackMeta` and `/ideas` are `noindex` (out of `publicPaths`, so out of the sitemap). `branchPlaces` (`website/src/seo.ts`, website stores first, else `branches`) feeds `department` in `businessJsonLd` and an "Our branches" list on the home and contact pages' server HTML when there are two or more. Product `Offer` adds `itemCondition` and `seller`; `image` falls back to the logo. `directoryPageHtml` titles with `brandName`. Tests: `src/test/websiteEngineTests.ts` (Website SEO), `src/test/platformPagesTests.ts` (directory). Since v1.33.0 |
| Ingredients and made to order (2026-12-29) | `products.update` (the two switches); selling as for any sale | `products.sold_to_customers` (default true) and `products.made_to_order` (default false, needs sold: `products_made_to_order_is_sold`). `fn_product_switches_guard` turns `show_on_website` off for an ingredient, refuses Made to order while stock > 0, refuses stock rising on a product already made to order (`20261231098`, not yet released; it also made counted again any made-to-order product holding stock), and clears the low-stock level. `fn_set_sale_line_cost` (BEFORE INSERT on `transaction_items`) refuses an ingredient (`fn_assert_sold`, hint `not_sold`) and, for a dish, calls `fn_take_recipe` (latest recipe, per yield, units converted, waste included, capped at stock with the shortfall in `notes`; rows `Production Consumption` with the receipt number and `for_product_id`), sets `made_to_order` and `unit_cost` = ingredient cost / quantity. `fn_process_transaction_item` skips stock for a dish. The sale's own books entry (cost of goods sold / Stock) carries the ingredient cost; no new source type. `fn_sale_void_reverse` and `cancel_sales_delivery` call `fn_give_back_recipe` (`Production Reversal`, once per reference); `deliver_sales_order` takes the recipe for a dish; `create_credit_note` puts no dish back and takes no cost back (`fn_credit_line_is_dish`). Website: `fn_product_available`, `get_product_availability`, `fn_public_storefront_data` show a dish in stock; `fn_shift_report_text` and `run_email_schedules` don't list it as out of stock. App: `src/utils/sellable.ts` (`isSoldAtTill`, `sellLimit`) in the cart, till, quotes, scan and regular orders. Test: `supabase/tests/production/made_to_order_test.sh`, `src/test/sellableTests.ts`. Migration `20261231078`, since v1.33.0 |
| Ingredients section (2026-12-29) | `ingredients.view`, `ingredients.create`, `ingredients.edit` (also the moves), `ingredients.delete`; module `production` | **The kitchen copy, the moves and `trg_bom_ingredients_only` are replaced by one shared stock in `20261231100` (next row); the rest stands.** An ingredient is a `products` row with `sold_to_customers = false`; `fn_product_switches_guard` (now `SECURITY DEFINER`) forces `category = 'Ingredients'`, `price = 0`, `show_on_website` off, checks `ingredients.delete` (or `products.delete`) on a soft delete and refuses it while the ingredient is in a recipe or holds stock. `products.ingredient_of` (unique while not deleted, `products_ingredient_of_not_sold`) links the kitchen copy of a counted product for sale; the guard copies its name and unit and `trg_kitchen_follows_product` keeps them in step; the product's unit change and removal are refused while the kitchen copy holds stock, and it can't become made to order. `move_to_ingredients(product, qty)` (makes the copy with `fn_kitchen_row` on first use) and `move_from_ingredients(ingredient, qty)` call `fn_move_kitchen_stock`: both rows locked, refuses more than the giver holds, the receiver's cost becomes the 2-dp average, rows `Moved to Ingredients` (product side) and `Moved from Product` (kitchen side) share a `MOV-` reference, the sign of the quantity shows the direction. The rounding cents go on the receiving row's `inventory_adjustments.value_rounding` and `acc_post_source` `stock_adj` posts them Stock / Stock loss (`trg_acc_stock_adj` and `acc_source_ids` include them); no new source type. `trg_bom_ingredients_only` refuses a product for sale on a recipe line (hint `not_ingredient`); `fn_link_recipe_ingredients()` moved existing lines to kitchen copies. Policies on `products`: `ingredients.view` reads, `ingredients.create` inserts and `ingredients.edit`/`delete` update only rows not sold. App: `InventoryView kind="ingredients"` (screen `ingredients`, G key `q`), `src/components/ingredients/IngredientSheet.tsx` and `MoveStockSheet.tsx`, `src/services/ingredients.ts`, `isIngredient`/`kitchenStockOf`/`listFor` in `src/utils/sellable.ts`; the product form keeps only Made to order; recipe pickers list ingredients only; global search opens ingredients on Ingredients without a price. Test: `supabase/tests/production/ingredients_section_test.sh`, `src/test/sellableTests.ts`. Migrations `20261231081` (enum values, own file) and `20261231082`. Not yet released (on test) |
| USSD ordering | `ussd` | Africa's Talking gateway, callback token in the URL |
| KRA monthly file | `kra-month-file` (`{ businessId, month }` = the month's xlsx as base64; `submit: true` locks the month and keeps the file) | Not yet released, migration `20261231061`. `kra_tax_lines` holds every sale, sales invoice, credit note and voided invoice line as KRA would see it (types B 16%, E 8%, C zero, A exempt, D no VAT; insert only, refunds negative; unique `(kind, source_id, line_key)`). Written by deferred constraint triggers `trg_kra_tax_sale` / `trg_kra_tax_sale_item` (transactions and their items, which offline sync saves separately), `trg_kra_tax_invoice` (+ `_void`) and `trg_kra_tax_credit_note`, through `fn_kra_tax_sale` (the same line amounts as `etims.ts` `saleRows` + `lineTotals`), `fn_kra_tax_invoice`, `fn_kra_tax_credit_note`. `fn_kra_tax_line_months` sets `tax_month` (Kenya time) and `reported_month` (the next open month when `tax_month` is submitted, then `late`). `kra_tax_months` + `kra_submit_month` (kra.manage, ended months only, advisory lock) / `kra_reopen_month` (reason, `audit_logs`); `kra_month_totals` gives the screen's figures. Tax status: `kra_tax_profile` (`vat_registered`, `kra_pin`, `tot_rate`) and `kra_save_tax_profile`; `vat_allowed` now reads `vat_registered`. `customers.kra_pin`. Permissions `kra.view` (Manager by default) and `kra.manage`. The workbook: `kra-month-file/workbook.ts` (exceljs), headers in `itax_columns.ts` (provisional). Tests: `supabase/tests/kra/kra_tax_profile_test.sh`, `kra_tax_lines_test.sh`, `kra_month_file_local.sh`, `supabase/tests/functions/kra_month_file_test.ts` |
| KRA eTIMS automatic (add-on `kra_auto`) | `kra-etims` (`status`, `connect`, `disconnect`, `sign_sale`; `drain` with the service key) | Through DigiTax only since `20261231062` (not yet released): direct KRA (OSCU) was removed, `kra_etims_settings.provider` must be `digitax`, `connect` and `sign_sale` of an unqueued sale need the add-on (`KRA_ADDON_REQUIRED`), and `fn_kra_queue_sale` / `fn_kra_queue_stock` queue only with it; queued work and credit notes on reported sales still drain after it ends. Providers are the `SENDERS` map in `index.ts`. Earlier history: since `20261231059` (not yet released, never run against the KRA sandbox): `trg_kra_queue_sale` queues every sale made while connected in `kra_etims_receipts` (status `queued`), `trg_kra_queue_credit_note` queues a credit note on such a sale in `kra_etims_credit_notes`; `run_kra_drain` (pg_cron `kra-drain`, every minute) calls `drain`, which takes work through `fn_kra_claim_batch` (sales first, a credit note only once its sale is signed, one at a time so invoice numbers follow the order of events). A credit note is sent as `rcptTyCd` R with `orgInvcNo` = the sale's invoice and repeats the item codes, tax type and prices kept in `kra_etims_receipts.items`. Failures wait 1, 2, 4 ... at most 360 minutes (`retryDelayMinutes`); the watchdog check `kra:reporting` reports anything waiting over 2 hours. Opening a receipt still sends its sale at once (`sign_sale`). Each line goes to KRA with its own tax type from `transaction_items.vat_type` (`20261231058`: `products.vat_type` B/E/C/A, copied to the line on insert by `trg_line_vat_type`, rates in `fn_vat_rate`; `deliver_regular_orders` charges VAT per product). `products.price_includes_vat` (`20261231080`, not yet released): the price is kept as typed, and while VAT is on a sale line gets `fn_sale_unit_price` (app: `cartForSale`) as its price before VAT, with line VAT = round(price x qty) - round(unit_price x qty), so the line adds back up to the shelf price; a sale with no VAT sends every line as the company's no-VAT type. The amounts are built in `etims.ts`. Tests: `supabase/tests/kra/kra_queue_test.sh`, `supabase/tests/functions/kra_etims_test.ts`. **DigiTax** (`20261231060`, not yet released): `digitax.ts` holds the call (`https://api.digitax.tech/ke/v2`, header `X-API-Key`, the shop's key in `kra_etims_secrets.api_key`) and the amounts; `digitax_send.ts` sends. A sale goes to `/sales-with-items` with the sale's id as `trader_invoice_number`, one line per product (`item_bar_code` = product id); its DigiTax id is saved in `provider_sale_id` at once, and from then on it is only looked up (`GET /sales/{id}`) until `COMPLETED`, so it is never sent twice. The till waits up to 14 seconds, the queue checks again on its next run. A refund goes to `/credit-notes-with-barcode`. Stock: `trg_kra_queue_stock_change` / `_new` mark a product in `kra_etims_stock`; `fn_kra_stock_target` gives what DigiTax should hold (shop stock + sales not sent yet - refunds not sent yet) and the movement type; `syncStock` sends the difference with `PUT /stock/adjust`, or registers the product with its stock. Watchdog check `kra:stock` reports stock waiting over 2 hours. A verify link on the other KRA system than the connection's stops the connection (`wrongSystem`). Tests: `digitax_test.ts`, `kra_queue_test.sh`, and `digitax_end_to_end.sh` with real calls to DigiTax's test system (not in CI) |
| Email | `send-email`, `email-drain` (every minute), `email-webhook` (Resend reports and inbound mail), `email-admin`, `email-unsubscribe` | Queued in `email_outbox`. Only provider reports move a message past *sent* |
| Cart reminder and back in stock | `email-drain` (templates `supabase/functions/shared/email/templates/shopping.ts`) | Kinds `cart_reminder` (delay 180 min = idle time) and `back_in_stock`, purpose `service`, category `orders`. Tables `website_carts` (one per `customer_accounts.id`) and `stock_alert_requests`, closed to clients (RLS, no grants, read-only plan trigger); RPCs `save_my_cart`, `my_cart`, `request_stock_alert`, `cancel_stock_alert`, `my_stock_alerts` refuse guests (`fn_shopper_account`). pg_cron `cart-reminders` (`*/15 * * * *`) runs `fn_queue_cart_reminders`: carts idle at least the kind's delay and changed in the last 7 days, no online order since, priced from `products` that pass `fn_product_buyable`; dedupe `cart:<account>:<updated epoch>`. Each cart is checked in its own subtransaction, so one bad cart never stops the run. `trg_cart_follows_branch` moves the saved cart when `customer_accounts.business_id` changes (branch switch). At sign-in the newer of the device's cart and the saved one wins (`pickCartOnSignIn`, `website/src/cartRules.ts`; `my_cart` returns `lines` and `updatedAt`), so an old device can't restore a cart already ordered elsewhere. Trigger `trg_products_back_in_stock` (stock from <= 0 to > 0) queues one email per open request under 60 days, dedupe `stock:<request id>`, and never blocks the stock change. The email links to `/products/<id>`, which `website/worker/index.ts` forwards (302) to the readable path (`productPathForId`, `website/src/seo.ts`). Tests: `supabase/tests/website/cart_stock_alerts_test.sh`, `supabase/tests/functions/customer_emails_test.ts`, `src/test/productLinkTests.ts`, `src/test/cartSyncTests.ts`. Migration `20261231088`, not yet released |
| Website product options and saved items | none (RPCs) | `products.website_group` / `website_option` (text, at most 60, trimmed and empty made NULL by `trg_tidy_website_group`), sent as `group` / `option` in the storefront JSON (`fn_public_storefront_data`). The website folds products with the same group (case-insensitive) into one card (`website/src/productGroups.ts`: `foldProducts`, `cardsFor`, `foldFor`, `groupOptions`, `sameGroup`, `matchesSearch`); till, stock and books are unchanged. Table `website_saved_items` (account, business, product; primary key account + product), closed to clients (RLS, no grants, read-only plan trigger); RPCs `save_item`, `unsave_item`, `merge_saved_items(uuid[])`, `my_saved_items()` refuse guests (`fn_shopper_account`), only products of the shopper's current business that are on the website (`fn_savable_product`), at most 100 per business; the list hides products no longer on the website. The device keeps one list per shop slug (`website/src/savedLists.ts`, `useSaved` in `website/src/store.ts`, key `kaykays-saved` version 1) and merges into the account once per account and shop. Tests: `supabase/tests/website/saved_items_test.sh`, `src/test/productGroupTests.ts`, `src/test/savedListTests.ts`. Migration `20261231089`, not yet released |
| Books and screens agree (2026-12-31 audit) | wallet top-up and debt added: `customers.debts` (top-up also a payment permission, through `process_business_payment`); pay back: `pos.create_sale` or `customers.debts` | Migration `20261231099`, not yet released. **Wallet top-up** `process_wallet_topup(..., p_method)` (default Cash for older apps) calls `process_business_payment`: payment row, money balance and books in one transaction, debt first. **Pay back** `process_wallet_spend(..., p_method)`: wallet down, `fn_post_money_asset` minus, ledger `wallet_usage` with reference `payout-...` and note "Paid back via <method>", posted Dr Customer wallet money / Cr the money account (was posted as the wallet paying debt). **Debt by hand** `adjust_customer_debt(business, customer, amount, 'add'/'subtract', ...)` replaces the app's two writes (`customerStore.adjustCustomerDebt`); `acc_post_source` posts `debt_adjustment` as Dr Opening balances / Cr Customers owe us ("Debt reduced by hand"; it was posted the other way). **Stock value**: enum value `Revaluation` (quantity 0, amount in `value_rounding`, label "Stock value" in `StockHistoryView`), written by `fn_stock_value_gap(product, old stock, old cost, value booked)`; called by `trg_product_cost_revalue` (AFTER UPDATE OF cost, only when stock and unit don't change), `receive_purchase_lines` (booked = received x price) and `create_supplier_return` (booked = minus quantity x return price); `trg_acc_stock_adj` and `acc_source_ids` include it; `acc_post_source` posts Stock / Stock losses & count differences. `acc_buying_lines` posts a supplier bill's difference to Stock losses & count differences instead of Stock. Production, transfers and kitchen moves keep their own average-cost valuing (2-dp rounding cents are not posted except on kitchen moves). App: Pay sheet asks the method for Top up and Pay back (`PaySheet.tsx`); `updateCustomer` no longer sends balances, points, tier or purchase count; the assistant's `adjust_wallet` reads a method and its `update_product` changes a unit through `change_product_unit`. Tests: `supabase/tests/payments/books_agree_test.sh` (62 checks) |
| One shared stock, dish rules, batch output, stock report (2026-12-31) | recipes `bom.create`/`bom.update`; batches `production.update`; `dish_shortages` any member; report `stock_report.view` | Migration `20261231100_one_shared_stock.sql`, not yet released. **Recipes:** `fn_bom_line_rules` (trigger `trg_bom_line_rules`, replaces `trg_bom_ingredients_only`) lets a line name any counted product, sold or not; it refuses a made-to-order product and the product the recipe makes. `fn_dish_line_problem(bom, ingredient, qty, unit, waste, dish_unit)` refuses a dish line whose amount for one item rounds more than 5% at 1 decimal (hint `unit_too_big`); `fn_product_switches_guard` runs it when Made to order is switched on, and refuses Made to order on a product used in a recipe and any new `ingredient_of`. `move_to_ingredients` now refuses. **Fold:** the migration moves each kitchen copy's stock back with `fn_move_kitchen_stock(..., false)`, points its `bom_ingredients` at the product and soft-deletes it (`ingredient_of` is kept on the removed row for old reports). The ingredient removal permission check is skipped when `auth.uid()` is null. **Batches:** `fn_complete_production_batch(batch, staff, p_actual)`: a different amount sets `planned_quantity` (new column) and `quantity_produced`; `fn_production_add_output` spreads the unchanged `ingredient_cost` over it and notes "(planned ...)". The two-argument form calls it with NULL. **Till:** `dish_shortages(business)` lists dishes whose latest recipe can't make one more (first short ingredient, need, have); `src/services/dishShortages.ts`, `POSView` card "Short: ..." and a toast; the sale still goes through (`fn_take_recipe` unchanged). **Report:** `stock_period_report_core` counts `quantity * pack_size`; adds per product `usedLines` (by batch product or dish, from `batch_id` / `for_product_id`), `toBranchLines`/`fromBranchLines` (by `stock_transfers.reference`), `kitchenMove`, `dishShort`, `madeToOrder`, `ingredient`, `kitchen`, and at the top `beingMade` and `branch`. `buildStockReport` and `stockReportText` in `src/services/stockReport.ts` (owner's WhatsApp layout); `StockReportView` shows dishes, Balanced, Being made. App: `MoveStockSheet.tsx` and `src/services/ingredients.ts` removed; `recipeIngredientChoices` in `src/utils/sellable.ts`. No new money movement or source type. Tests: `supabase/tests/production/one_shared_stock_test.sh` (50), `made_to_order_test.sh` (rice in g), `src/test/sellableTests.ts`, stock report cases in `src/test/runTests.ts`; `ingredients_section_test.sh` removed |
| Sales saved at the same moment keep the Payments balance right (2027-01-01) | none (trigger) | Migration `20261231108_sale_money_balance_race.sql`, not yet released. `fn_process_completed_transaction` adds the sale to `money_assets.balance` in one `INSERT ... ON CONFLICT DO UPDATE SET balance = balance + ...` (before: read the balance, then write it back plus the sale, which lost amounts when sales saved together). The migration resets any `money_assets.balance` that differs from the sum of its own `payment_asset_ledger` rows to that sum. Found on the test DB by the volume test (Finance > Checks showed Cash and M-Pesa short of the books) |
| Cash floor, one phone per customer, codes on debt payments (2027-01-01) | as before: debt payment `customers.debts` or `payments.cash`; top-up `customers.debts` | Migration `20261231101_cash_floor_phone_codes.sql`, not yet released. **Cash floor:** `fn_post_money_asset` raises "Not enough cash: the app has KSh X in cash, this needs KSh Y..." when a Cash minus would leave `money_assets.balance` below 0, before the `payment_asset_ledger` row; every caller (expenses, petty cash, supplier payments, refunds, pay back, voids) is refused with it and its transaction is undone. Other methods are not floored. A balance already below 0 can still go up. **One phone:** trigger `trg_customer_phone_once` (`fn_customer_phone_once`, BEFORE INSERT / UPDATE OF phone, deleted_at) refuses a staff write (`current_user = 'authenticated'`) when another live, unmerged customer of the business has the same `fn_phone_key`; website sign-ups and merges (definer functions) are not blocked and are still flagged by `fn_flag_duplicate_signup`. **Codes:** `process_debt_payment(..., p_payment_code)` and `process_wallet_topup(..., p_method, p_payment_code)` (old signatures dropped) call `fn_customer_payment_code`: M-Pesa, Airtel Money and Bank need a code (tidied by `fn_tidy_payment_ref`, 6-40 of `A-Z0-9/_.-`), refused when a live sale has it as `payment_ref` or a payment has it as `reference_code` for another customer or amount; the code is the payment's `reference_code`, so the same code sent again for the same customer and amount does nothing. App: Pay sheet code box for Pay debt and Top up with those methods (`PaySheet.tsx`), passed by `customerStore.payCustomerDebt`/`depositCustomerWallet` and `SupabaseService.processDebtPayment`/`processWalletTopup`. Tests: `supabase/tests/payments/cash_floor_codes_test.sh` (34), `debt_payment_money_test.sh`, `books_agree_test.sh` |
| Expense above 0, removal reason, own name, function sign-in (2027-01-01) | remove: `expenses.delete` | Migration `20261231102_expense_above_zero_petty_name.sql`, not yet released. `expenses_amount_check` is now `amount > 0`. `record_petty_cash` and `remove_petty_cash` fall back to the signed-in person's `users.name` when `fn_my_employee` has no row (the owner in a branch), then 'Staff'. `remove_expense(expense, reason)` (SECURITY DEFINER, `expenses.delete`) soft-deletes any expense with `removed_by` and `removed_reason`; `ExpenseRepository.delete(id, reason)` calls it and `ExpensesPanel.tsx` asks the reason; the money balance and books follow the existing expense triggers. Expense descriptions are no longer lowercased (`repositories.ts`). Edge functions `canva-connect`, `website-domain`, `ops-alert` and `send-email` called `auth.getUser()` with no token (always no user, 401 "Sign in first."); they now pass the caller's token (`bearerToken` in `shared/cors.ts`). The bill sheet hides VAT unless `useVatPercent` > 0 (`BuyingSheets.tsx`). Test fixtures start each test company with KSh 1,000,000 counted (`acc_reconcile_money`). Tests: `supabase/tests/payments/expense_rules_test.sh` (13) |
| Cashier receives transfers (2027-01-01, owner decision) | `inventory.receive_stock` | Migration `20261231103_cashier_receives_stock.sql`, not yet released. The Cashier default (`role_default_permissions`, same list as `SYSTEM_ROLES` in `src/utils/permissions.ts`) gains `inventory.receive_stock`; every business with a saved Cashier role gets it too unless already set. `receive_stock_transfer` checks it; `restock_from_supplier` also needs `purchases.create`, which a Cashier lacks. Test: `supabase/tests/permissions/permissions_test.sh` |
| Owner's name on records, notification ids (2027-01-01) | as before | Migration `20261231105_owner_name_on_records.sql`, not yet released. `pay_rider`, `remove_rider_payment`, `save_promotion`, `save_referral_campaign`, `decide_referral` and `set_referral_code_status` record `fn_my_display_name` (employee name, then `users.name`, then 'Staff') where they wrote `fn_my_employee(...).name` or 'Staff', so an owner with no employee row in the branch is named. App notifications get `crypto.randomUUID()` ids (`notificationService.ts`); the old `notif-<time>-<n>` went through `toUuid`, which keeps 16 characters, so two in one second clashed. Test: `supabase/tests/payments/rider_pay_test.sh` |
| Home past 1,000 sales (2027-01-01) | as before | App only. The app keeps the newest 1,000 sales (`TransactionRepository.getAll`). When Home's range and the period it compares with reach past the oldest of those, `HomeDashboard.tsx` reads that window with `TransactionRepository.getRange` (paged by 1,000, same columns and mapping `mapTransactionRow` in `src/services/repositories.ts`) and lays the live list on top. Checked with 2,963 sales on a test branch: 30 days = KSh 292,700.00 from 1,464 sales, as the database. |
| Packs and pieces | `products.update` adds, edits and removes packs; reading needs `products.view`, `inventory.view` or `pos.create_sale` | Table `product_packs` (`name` 1 to 30, `size` `numeric(14,2)` from 0.01 and never 1 (a Half litre is 0.5; migration `20261231109_packs_smaller_than_one.sql`, not yet released, which also gives `products.stock`, the `inventory_adjustments` stock columns, `kra_etims_stock.stock_sent` and every line's `pack_size` 2 decimals, and makes every function that tested `pack_size > 1` test `pack_size <> 1`), `price` above 0, optional `barcode`, `sort`, soft delete `deleted_at`; names unique per product and barcodes unique per business among live packs; `fn_product_pack_tidy` sets `business_id` from the product and refuses a barcode equal to a product's code; RLS, GRANT SELECT/INSERT/UPDATE to `authenticated`, read-only plan trigger). Every line table (`transaction_items`, `online_order_items`, `quote_lines`, `sales_order_lines`, `sales_invoice_lines`, `sales_delivery_lines`, `credit_note_lines`, `purchase_items`, `purchase_receipt_lines`, `supplier_return_lines`, `regular_order_days`, `kra_tax_lines`) has `pack_id`, `pack_name`, `pack_size` (default 1); the BEFORE INSERT trigger `trg_00_line_pack` (`fn_fill_line_pack`) fills name and size from `pack_id`, refuses a pack of another product or a removed one and a part pack, and keeps a copied line's pack when `app.copy_line_pack` is on. Stock moves `fn_line_pieces(quantity, pack_size)` pieces; money stays `unit_price x quantity` with the pack's price; a pack line's `unit_cost` = `pack_size x cost`. Patched: `record_till_sale`, `process_customer_transaction`, `fn_process_transaction_item`, `fn_set_sale_line_cost`, `fn_sale_void_reverse`, `create_credit_note`, the three online order settle functions, `fn_build_online_order` (prices from `packId`, checks pieces per product over the cart), `fn_held_quantities`, `get_product_availability` and `fn_public_storefront_data` (`packs` with `available`, `inStock`), `receive_purchase_lines` (cost per piece = price / size), `create_supplier_return`, `sd_norm_lines` (passes `packId`), `save_quote`, `save_sales_order`, `quote_to_order`, `invoice_sales_order`, `deliver_sales_order`, `cancel_sales_delivery`, `receive_stock_transfer`, `fn_promo_evaluate` (counts pieces), `fn_receipt_paper`, `save_my_cart`, `fn_queue_cart_reminders`, `fn_order_public`, `fn_email_order_payload_core`. Shared maths: `supabase/functions/shared/packs.ts` (`linePieces`, `stockInPacks`, `packAvailable`, `packCostsMore`, `packLabel`, `packByBarcode`), used by the app, the receipt code and eTIMS (`saleRows` sends a pack line as its pieces at the price per piece; `refundItems` likewise). App: `PacksEditor.tsx`, `PackPicker.tsx`, `packChoices.ts`, `src/services/salePayload.ts`, the cart keys lines by product and pack (`src/stores/cartStore.ts`). Website: `website/src/cartRules.ts` (`capLine`, `addToLines`, `linePrice`, `fromSavedLines`), `PackButtons` in `OptionPicker.tsx`. Review fixes (`20261231094`): pack lines are whole, refund lines too (`trg_credit_line_whole_pack`); a made-to-order product sells by the piece only; `change_product_unit` is refused while a product has live packs; `sale_refund_lines` names a pack line; `fn_sale_promotion_commit` passes `pack_id` so the saved promotion counts pieces like the preview; the offline sync's direct `transaction_items` insert may name a removed pack, while `record_till_sale` and `process_customer_transaction` set `app.live_pack_only` and need a live one; the pack trigger is off `regular_order_days` (no product on the row). App: a cart pack line carries its price in `product.price` (VAT taken out by `cartForSale`, or a quoted price) and `saleLinePayload` sends that; **Sell in POS** uses `quoteToCartItems` (`src/services/quoteCart.ts`). Small fixes (`20261231097`): `fn_kra_line_pack` names a pack line in `kra_tax_lines.item_name` ("Eggs, Tray (30)", unless the name already carries the pack); `fn_public_storefront_data` lists no packs for a made-to-order product; `quote_to_order` switches `app.copy_line_pack` off after copying. App: pack barcodes are read by `readPackCode` (`src/utils/productCode.ts`) in the POS search box, **Scan products** and the camera (`understand` in `src/services/codeReader/found.ts`), whose lines are keyed by product and pack (`src/components/products/scanLines.ts`); `resumeHeld` caps every line of a product against the shelf together; the cart quantity box takes whole packs on a pack line (`typedQty`, `quantityText` in `QuantityInput.tsx`); `PacksEditor` edits a saved pack's barcode. Website: `lineSoldOut` (`cartRules.ts`) notes a sold-out pack line in the cart and blocks Checkout. Not done: the regular order day editor. Tests: `supabase/tests/stock/packs_test.sh`, `src/test/packsTests.ts`, `src/test/websitePacksTests.ts`, `supabase/tests/functions/digitax_test.ts`. Migrations `20261231090` to `20261231094` and `20261231097`, not yet released |
| Trips after rider pay | `deliveries.assign` | Migration `20261231110_trips_after_rider_paid.sql`, not yet released. `fn_rider_paid_for(kind, id)` is true when a `rider_pay_links` row for the delivery or trip has a payment (`expenses`) not removed. `group_deliveries` refuses a paid delivery; `ungroup_delivery_trip` and `set_delivery_trip_pay` refuse a paid trip; `get_delivery_board` adds `rider_paid` per row. `DeliveryTripsBoard.tsx` hides the tick box and Undo for paid ones and shows customers' delivery fees, the trip pay and the difference the shop keeps (already in the books: the fee is sales income, the trip pay is `rider_pay` spending). No new money movement. Tests: `supabase/tests/payments/rider_pay_test.sh` (trips section), `supabase/tests/stock/packs_test.sh` (Half and Quarter) |
| Parallel till sales | Anyone who may sell (`pos.create_sale`) | `record_till_sale` and `process_customer_transaction` first call `fn_lock_sale_products(business_id, items)` (SECURITY DEFINER, member of the shop only), which locks the sale's product rows in id order before anything is written. Two tills selling the same product at the same moment wait their turn instead of deadlocking (`40P01`): before, a sale locked books and money rows while saving its header and then waited for the product row held by another sale. Found by the volume test on the test database (2027-01-01, about 1 sale in 300 failed with 3 to 8 at a time). Test: `supabase/tests/sales/parallel_sales_test.sh` (8 sessions x 40 sales: all saved, stock and money move by exactly the sales, one books entry each, books balanced, no deadlock). Migration `20261231106`, not yet released |
| Emails people write (Compose) | `email-admin` (`broadcast_preview`, `broadcast_test`), `email-drain` | Table `email_broadcasts` (pieces, never HTML), functions `email_broadcast_*`, cron `email-broadcasts` every minute for scheduled ones; one outbox row per person, kinds `staff_message` and `platform_owner_message`; pictures in the public bucket `email-media`. Permission `email.send_workers`, or platform admin. Details: `docs/EMAIL_SYSTEM.md`, Compose. Tests: `supabase/tests/email/compose_email_test.sh`. Migration `20261231046`, not yet released |
| Business email addresses | `website-domain` (action `receiving_check`), `email-drain` | Migration `20261231030`, not in a release yet. Modules `business_email` (handle on the platform domain, table `business_email_handles`, a changed handle is held 60 days) and `own_domain_email` (needs `own_domain`; receiving status on `business_email_domains`). `fn_email_resolve_recipient` maps a recipient to a business and mailbox; `fn_email_inbox_receive` rewrites it to `<mailbox>+<inbox key>@<main domain>` for the existing core, keeps mail it cannot file in `email_inbox_unfiled` (add-on off, domain not receiving), and sends unknown names to platform Support as before. `fn_email_shop` adds `emailHandle` and `receivingDomain`, which `inboxReplyAddress` (`supabase/functions/shared/mailer.ts`) puts in Reply-To. `receiving_check` looks the MX up over DNS-over-HTTPS and compares it with the secret `RESEND_INBOUND_MX` (not tried against Resend or a real domain). `fn_email_public_address` (migration `20261231036`) gives the same clean address to `email_inbox_overview` and to inbox replies (`email_inbox_reply`), which then carry no thread code; the answer is matched by sender and subject. From stays the platform sender with the business's name unless the business sends from its own verified domain. Tests: `supabase/tests/email/business_handles_test.sh`, `business_receiving_test.sh`, `business_domain_test.sh`, `supabase/tests/functions/business_from_test.ts`, `receiving_check_test.ts` |
| Platform admin invitations | `platform_admins_list`, `platform_admin_add`, `platform_admin_invite_mine`, `platform_admin_invite_respond`, `platform_admin_set_manage`, `platform_admin_remove` | Migration `20261231035`, not in a release yet. `platform_admins.is_owner` (set by trigger on the first admin; `fn_platform_admins_lock` refuses removing or demoting that row) and `can_manage_admins`. `platform_admin_add` only invites and queues email `platform_admin_invite`; `platform_admin_claim` now always returns false for older builds. Test: `supabase/tests/website/platform_admins_test.sh` |
| Notification tones on Android | `send-fcm` | Not in a release yet. Android 8+ plays the channel's sound, so each tone has a channel `tone_<sound name>`, made by `src/core/native/NotificationService.ts`; `send-fcm` sends that `channel_id` (a build without the channel uses the manifest's `default`). The tone list is in `notificationTone.ts` and `send-fcm/index.ts`. Not tried on a phone |
| Canva | `canva-connect` | Each person connects their own account with OAuth and PKCE |
| Push and alarms | `send-fcm`, `alarm-sync`, `accept-alert` | Firebase messaging; reminders copied to each person's phones |
| Notification levels | `send-fcm` | Not in a release yet, migration `20261231072`. Levels ring/sound/quiet/off: `fn_notification_level` (ring from `fn_ringing_alert_target`, else the quieter of the business level in `notification_type_levels` or `fn_notification_default_level`, and the person's `notification_preferences.level`). `fn_notification_push_plan(id)` gives each recipient's level and same-type count in the last 2 minutes; `send-fcm/pushPlan.ts` `planPush` turns it into ring/sound/silent/skip (silent: Android channel `quiet`, tray `tag` = type; at most one sound per device per 30 s via `device_fcm_tokens.last_sound_at`). RPCs `set_business_notification_level` (settings.update) and `set_my_notification_level`. Tests: `supabase/tests/notifications/levels_test.sh`, `src/test/pushPlanTests.ts`, `src/test/stockAlertTests.ts`. Not tried on a phone |
| Operator alerts | `ops-alert` | Telegram. Health check for uptime monitors |

The full list, with the JWT setting and each function's purpose, is in
[generated/edge-functions.md](generated/edge-functions.md).

### 7.1 Paystack for a company's customers

Migration `20261231038_paystack_mpesa.sql`, not yet in a release.

- **Who sends a prompt:** `fn_prompt_provider(business, method)` answers `own` (Daraja or Airtel keys saved),
  `paystack` (key saved and `card_payment_settings.prompts_enabled`) or null. `mpesa-payments`,
  `airtel-payments` and `customer-checkout` all ask it. It never falls through from one to the other.
- **Records:** a Paystack prompt is an ordinary `mpesa_transactions` or `airtel_transactions` row with
  `provider = 'paystack'` and our reference. The row is saved before Paystack is called. Links are
  `card_payments` rows; `paid_method` says what the customer used.
- **Settling:** `settle_paystack_prompt` and `settle_paystack_card`, called by whichever comes first:
  `card-webhook` (signature checked with that branch's key, then verified with Paystack), a check from the
  screen, or `payment-sweep`. An "abandoned" page counts as waiting for 30 minutes.
- **Where the money counts:** `payments.collected_by` and `transactions.paystack_amount` are set by the
  database only. Triggers move that part to the **Paystack** balance (`money_assets`), and `acc_post_source`
  books it in account 1040.
- **Fee:** `fn_record_paystack_fee` writes one `expenses` row per payment (`provider_fee`), from the fee
  Paystack reports. `fn_expense_fee_guard` blocks changes to it.
- **Payouts:** `run_paystack_payouts` (pg_cron, 04:30 UTC) wakes `payment-sweep`, which reads paid settlements
  and calls `record_paystack_payout`. Tables `paystack_payouts` and `paystack_payout_items` (each payment is
  paid out once); books source `paystack_payout`.
- **Website:** `website_accepts_mpesa`, `website_accepts_airtel` and `website_accepts_cards` decide what the
  order page offers.
- **Tests:** `supabase/tests/payments/paystack_mpesa_test.sh` and `supabase/tests/functions/paystack_prompt_test.ts`
  (Paystack is mocked; no real payment has been made).

Migration `20261231039_platform_pay_ways.sql`, not yet in a release: `platform_settings.pay_mpesa`, `pay_card`
and `pay_wallet`, set by `platform_set_pay_ways`, read by `platform_pay_ways`. Trigger
`trg_platform_checkout_way` refuses a new attempt by a way that is off, except automatic renewals.
Test: `supabase/tests/saas/pay_ways_test.sh`.

**Test-only modes (not yet in a release).** `isTestSystem()` in `supabase/functions/shared/system.ts`
is true only on the test project (`alydvbkyxylthxmwsibe`) or a local Supabase; every other address
counts as live. On live:

- `darajaKeys()` (`customer-checkout/daraja.ts`) returns null for sandbox keys, so no prompt, till
  registration or sweep runs on them; `mpesa-payments` refuses `save_keys` with sandbox and `test_till`
  (`TEST_ONLY`); `till-callback` drops payloads marked `_test`, and every payment for a company whose saved keys are still sandbox.
- `keysFor()` (`airtel-payments/settle.ts`) returns null for staging keys; `save_keys` refuses staging.
- `paystackKeyAllowed()` refuses `sk_test_` keys in `card-payments` (saving and charging), `card-webhook`,
  `platform-pay`, `platform-webhook` and `payment-sweep`. Plan checkout says payment is not set up until
  `PLATFORM_PAYSTACK_SECRET_KEY` on live is an `sk_live_` key.
- `kra-etims` refuses the key of a DigiTax test business on live (DigiTax writes `TEST` into those keys).
  Denso POS Test takes only such keys, so a test sale can't reach the real KRA.

The app hides the same choices with `isTestSystem()` in `src/config/system.ts` (from the Supabase
address the build uses).

## 8. AI

| Function | Purpose |
|---|---|
| `chat` | The Assistant. Plain-text answers, drafts returned as cards to confirm |
| `bi-analyze` | Home advisor (Kim). Figures from the books, worked out in code; the AI explains them |
| `area-advisor` | Advisor cards on Promotions & Points and Payments & Expenses |
| `complaints` | One summary of a company's open feedback |
| `customer-assistant` | The public shop assistant. Answers that can be rule-based stay rule-based; AI replies are checked |
| `ai-config` | Per company on or off, per use. The platform sets the provider and model |

Each AI call is counted in `ai_usage` against the plan's daily cap. Data read for the AI uses the
signed-in person's own access, so an assistant cannot show more than the person can see.

## 9. Authentication

- Supabase Auth with email and password. Two-step sign-in (MFA) is available.
- Email verification and password reset codes are generated and checked by `auth-otp` only. A code is
  never returned to the client. One code per email and kind every 45 s is decided in one database
  statement (`otp_issue_wait`, migration `20261231014`), so simultaneous requests send one email. A
  repeat inside the wait gets the seconds left (`retryIn`), not a second email. If the email fails the
  code is released (`otp_release`). Sending and checking have separate rate limits, and sending is
  refused when the limiter is unavailable. Every limit is per email or per network (IP), never one
  bucket for the whole app (`auth-otp/index.ts`, `shared/cors.ts`; released in v1.26.0, migration
  `20261231031`): codes sent, 6 per email an hour and 60 per network per 10 min; requests, 300 per
  network per 10 min; code checks, 150 per network per 10 min and 60 per email an hour; and a
  3,000-a-day platform cost cap. The send limits only count emails that went out
  (`rate_limit_peek` / `rate_limit_bump`, migration `20261231015`). The network is `cf-connecting-ip`
  (else the first `X-Forwarded-For` entry), IPv6 by its /64; an unknown or private address skips the
  network limit. Each refusal is HTTP 429 with `retryIn` seconds, a `Retry-After` header and a message
  that says which limit and how long ("ask for another in 23 minutes"), from `rate_limit_wait`. Full
  table and reasons: `docs/RATE_LIMITS.md`. After 3 failed sends within 60 s the function answers "Email is slow right now" at once
  instead of waiting on the provider, and a successful send closes it. Codes are sent straight away,
  never queued, so there is no backlog of old codes to send later. Other email goes through
  `email_outbox`, where promotions go last and are capped per day. Calls to outside services have a 15 s limit
  (`shared/timeouts.ts`).
- A sign-up whose email was never confirmed with the code is removed after 7 days by the nightly
  `unverified-signup-cleanup` job (`run_unverified_signup_cleanup`, migration `20261231031`, released in
  v1.26.0), so the address can sign up again. It uses `fn_remove_unused_login`, so an account with a
  branch, a company, a supplier or shop account, an admin role, a Google sign-in or a claimed
  invitation is never removed. Before this nothing removed them.
- The app only says "You're offline" after a fresh check of the server fails (`networkService.ts`:
  10 s per check, a second check 2 s later before switching to offline; `offlineBlock` re-checks a
  saved "offline" answer before refusing).
- Sign-out revokes the session on the server: a pre-request check refuses a signed-out token.
- Shoppers sign in per company through `shop-auth`. Each (company, email) is its own login behind an
  internal alias address, so one email can have a different password at each company and no company
  sees another's accounts.
- Invitations are accepted only by the invited email (`verified_email` is the server's truth).
- **Staff sign-in with Google** (not yet in a release; `docs/adr/0001-google-sign-in-staff-app.md`,
  setup in `docs/operations/google-sign-in.md`). Supabase's Google provider is not used for staff: with
  "Confirm email" off it would join Google to an unverified password account. Instead the `staff-auth`
  function (`verify_jwt = false`) checks the ID token with `verifyGoogleIdToken`, which accepts a list of
  client IDs (`GOOGLE_CLIENT_ID` for web and Android, `GOOGLE_DESKTOP_CLIENT_ID`), and opens a session with
  `generateLink` + `verifyOtp`, as `shop-auth` does. Action `google` takes the token (web: Google Identity
  Services; Android: Credential Manager, `GoogleSignInPlugin.java`); action `google_code` takes a desktop
  PKCE code from the loopback page (`src-tauri/src/google_loopback.rs`, `127.0.0.1` only, closed after one
  reply, on cancel or after 5 minutes) and swaps it with `GOOGLE_DESKTOP_CLIENT_SECRET` on the server.
  `staff_google_find` / `staff_google_finish` (migration `20261231034`, service role only): a new email
  gets a confirmed account and `verified_email`; a verified account is the same account; an unverified one
  has its password replaced, then `otp_after_password_reset` drops invite claims and sessions. The Google
  `sub` is kept in `app_metadata.google_sub`. Customer logins are refused. Limits: 150 per network per
  10 min, 20 per email an hour. Tests: `supabase/tests/functions/staff_auth_test.ts`,
  `supabase/tests/otp/staff_google_test.sh`, `cargo test google_loopback`.
- **A phone belongs to one staff account** (migration `20261231034`). `handle_new_user` refuses a staff
  sign-up whose phone another account has (the insert rolls back, nothing is saved); customer logins
  still just leave the phone off. The app asks first through `auth-otp` action `phone_check`
  (`staff_phone_taken`) so it can say "This phone number is already used by another account." The
  Google phone step (`saveMyPhone`) checks the same way, and `users_phone_key` is the last guard.

## 10. Scheduled jobs

Scheduled work runs in Postgres (`pg_cron`) and calls functions or SQL. The full list with schedules is
in [generated/edge-functions.md](generated/edge-functions.md). The main ones:

| Job | Does |
|---|---|
| `email-drain` | Sends queued email every minute |
| `payment-sweep` | Checks payment prompts that have not finished |
| `ring-regular-orders`, `process-schedule-reminders`, `escalate-unaccepted-alerts` | Reminders and alerts |
| `buying-nightly` | Overnight buying suggestions |
| `ops-watchdog` | Checks the system and alerts the operator |
| `run-due-backups` | Starts backups that are due |
| `data-retention`, `purge-security-data` | Removes records past their keeping period |
| `purge-deleted-companies` | Purges companies that have been deleted and waited out their delay |
| `maintenance-jobs` | Every minute: starts maintenance windows on time, sends the 1-hour reminder, sends the status copy to the website Worker (migration `20261231026`, not in a release yet) |
| `data-exports` | Every 5 minutes: wakes `export-company` when a full export waits or an old one has expired (migration `20261231027`, not in a release yet) |

## 11. Security

- Secrets (keys, tokens, callback secrets) live in Supabase secrets or Vault, and in GitHub secrets for CI.
  The app never holds one.
- Callbacks from outside services are authorised by a secret in the URL or by a signature, because they
  cannot send a Supabase JWT. Functions that skip the JWT check are listed in the generated reference.
- Audit trail: triggers write changes to protected records to `audit_logs` (`fn_audit_row_change`, `fn_audit_sale_change`,
  `fn_audit_sale_item_change`, `fn_employee_sensitive_audit`, and `fn_audit_role_permissions`, one entry per save of a
  role). Entries cannot be edited or deleted. `20261231041` (not in a release yet): presence (`last_seen_at`), the open
  shift and a sale's effect on its customer are ignored, PINs and workers' pay are never written, and added or removed
  records keep `details.facts`. Adding an audited table: check which columns the app or a timer updates on its own and
  ignore them, or the log fills with them.
- Security checks run in CI: `security.yml` (secret scanning), `db-checks.yml` (database checks, grants),
  and `scripts/check-live-grants.sh` after every push.
- The threat register is in [docs/security/threat-register.md](../../docs/security/threat-register.md).
- Passwords: at least 8 characters, letters and digits. Forms that make an account ask for it twice
  (`confirmProblem` in `src/utils/passwordRule.ts`, used by the staff app and the website; not yet in a release).
  This is checked on the form only; the server receives one password.
- Test data: `supabase/seed_quick.sql` fills only an empty database and refuses to run on one that has a business.

## 12. Build, test and run

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server against the **test** database (`--mode test`) |
| `npm run dev:live` | Dev server against the live database. Use with care |
| `npm run build` | Production build of the staff app |
| `npm run lint` | `tsc --noEmit` (TypeScript strict mode) |
| `npm test` | `tsx src/test/runTests.ts` |
| `npm run website:dev` / `website:build` | The customer website (build also prerenders pages) |
| `npm run tauri:dev` / `tauri:build` | Desktop shells |
| `npx cap sync android` | Android project |

Database tests are shell scripts in `supabase/tests/`, run with `scripts/run-db-tests.sh` against a test
database. The money tests must pass before a money change is released (Section 6.3).

## 13. Release pipeline

Read [docs/RELEASE_PIPELINE.md](../../docs/RELEASE_PIPELINE.md) for the full steps. In short:

1. **Work and ship to test.** `npm run ship` commits, merges into the `test` branch and pushes. CI builds
   **Denso POS Test** version `X.Y.Z-N`, applies migrations and deploys the functions to the **test** project,
   publishes the private test build and deploys the test web app and website. It never touches live.
2. **Try it** in Denso POS Test.
3. **Promote to live.** `npm run promote` moves `main` to exactly the tested commit and asks you to type
   `live`. CI rebuilds it with the live settings, applies migrations to the live database, deploys every
   function, publishes the release, and deploys the web.
4. Version numbers come from commit messages: `feat:` raises the minor number, `fix:` the patch, and
   `wip:`, `docs:` and `chore:` do not make a new version.

Web deploys use `scripts/deploy-web.sh`, blue-green on Cloudflare Workers.

After a live website deploy, `deploy-web.yml` resubmits `https://denso.co.ke/sitemap.xml` to Google Search
Console with `scripts/search-console.mjs` (a Google Cloud service account key in the `GSC_SERVICE_ACCOUNT_JSON`
secret; the step is skipped while the secret is empty and never fails the deploy). `npm run seo:google` shows
when Google last read the sitemap, how many pages it found and whether each page is indexed (URL Inspection
API). "Request indexing" has no API and stays a manual step. Set-up:
[docs/operations/search-console-api.md](../../docs/operations/search-console-api.md). Not yet released; whether
the key is set up can't be shown from the code.

**Rollback**

| What went wrong | Roll back with |
|---|---|
| The web app or website | Run the `rollback-web.yml` workflow in GitHub Actions, which switches to the previous version |
| The staff app (desktop or Android) | Installers are published to the release repository and running apps update from its manifest. Do not revert `main`: promote a corrected build with a `fix:` commit so every installed copy moves forward |
| The database | Migrations are applied forward only. Recovery is a restore from a backup, following the [restore runbook](../../docs/BACKUP_AND_RESTORE_RUNBOOK.md). Check the backup's age before deciding |
| An edge function | Redeploy the last good commit's function with `npx supabase functions deploy <name> --project-ref <ref>` |

Desktop and Android installers are published to the release repository, and running apps update from
its manifest.

## 14. Operations

### 14.1 Monitoring

- `ops-alert` answers a health check for uptime monitors and sends problems to the operator's Telegram.
- `ops-watchdog` runs on a schedule and alerts on failures. Test it with `SELECT public.run_ops_watchdog(true);`
  and check that the test message arrives.
- The app's own problem reports come to the operator's console (Problem reports).

### 14.2 Backups

- The runner in `backup-runner/` (a public repo, started hourly by `workers/backup-trigger/`) takes the database
  backup and locks it with `age` public keys; `backup-second-copy.yml` (a daily copy in repo
  artifacts) has no schedule and refuses to run while the code repo is public. The weekly restore test fails
  unless every table in the backup was compared.
  `scripts/db-backup.sh` is the owner's tool: list, open a copy locally, roll live back, restore into a new project,
  and (not in a release yet) `restore-company TENANT_ID [--apply] [TABLE...]`, which brings back one company's
  editable records from the opened copy through `backup_restore_company_merge` while only that company is closed.
  It brings kinds back in link order (`COMPANY_TABLES`) and, since `20261231075` (v1.33.0), empties
  any single-column link whose target is on neither live nor the rows being brought back (`links_cleared` in the
  result). `get NAME|latest [DIR]` saves a backup, still locked, for an offline copy, and `restore FILE` opens
  such a file without R2. Without a local `psql` the tool runs the one in the `postgres:17` image.
  The same runner backs up both the live and the test project (`target` input; each has a GitHub Environment
  `live` / `test` with its own secrets and its own bucket, `denso-db-backups` / `denso-db-backups-test`);
  the Worker starts both every hour and Telegram messages start with `[LIVE]` or `[TEST]`. The owner's tool
  works on test with `--test` first (`scripts/db-backup.sh --test list`) and refuses settings that point at
  the other project. The second copy, when on, is for live only.
  A failed run reported through `record_backup_run`, or the watchdog's `backup:fresh` problem, queues the
  `backup_failed` email to every platform admin via `fn_backup_email_admins` (6 h cooldown per admin, one
  email per quiet spell; template `shared/email/templates/backups.ts`; migration `20261231029`, not in a release yet).
  Whether any of it runs on live or test can't be shown from the code; see the restore runbook below.

### 14.2a Maintenance windows and status copy

Not in a release yet (migration `20261231026`).

- `maintenance_windows` holds each window (scope `platform` or `company`, kind `planned`, `emergency` or
  `restore`). The Console calls `platform_maintenance_schedule / start / extend / end / cancel / list` and
  `platform_status_incident_set`; all check `is_platform_admin()`.
- `fn_guard_maintenance` is a BEFORE INSERT/UPDATE/DELETE row trigger on every public table with `business_id`
  and on `businesses` (attached by `fn_maintenance_attach_guards()`; `supabase/tests/maintenance/maintenance_test.sh`
  fails if a business table lacks it). With no window running it returns at once. In a planned or emergency window
  it refuses writes made by a person (a sign-in token, or role `anon`/`authenticated`); in a restore window it
  refuses every write. Platform admins, `isms.maintenance_bypass = on` and `session_replication_role = replica`
  pass. Exempt tables: `fn_maintenance_exempt_tables()`, `email_*`, `backup_*`.
- The refusal is ERRCODE `55000`, message `MAINTENANCE|<until>|<reason>`; `toUserMessage` turns it into
  "Read-only until ...". The offline sales queue stops sending during a window (`salesOutbox.flush`).
- `maintenance_state(business)` and `shop_maintenance_state(slug)` are what the app and website read.
  `maintenance_status_json()` is pushed by `fn_maintenance_push` (pg_net) to `POST /status.json` on the website
  Worker (header `x-status-key`, Vault `status_push_url` and `status_push_key`, Worker secret `STATUS_PUSH_KEY`,
  KV binding `STATUS`). The app reads `GET https://<platform domain>/status.json` every minute and asks the
  database when it changed. Until the owner sets the KV binding and secrets, the copy is not sent and the app
  uses the database only.
- Emails: `maintenance_scheduled`, `_reminder`, `_cancelled`, `_ended` (`templates/maintenance.ts`), to owners
  and active staff of each company in scope (`fn_maintenance_notify`).

### 14.2b Full export and bringing records back

Not in a release yet (migrations `20261231027`, `20261231028`, `20261231079`).

- `request_company_export` (needs `export.data`) queues a `data_exports` row and wakes `export-company`, which
  reads every table in `export_company_tables()` for the company's branches, leaves out columns matching
  `export_secret_column_pattern()`, adds `export_company_files()` (up to 150 MB), and writes
  `<branch id>/<export id>.zip` to the private bucket `data-exports`. `data_export_finish` emails the signed link
  (`data_export_ready`). A trigger on `tenants.archived_at` queues one before a company is deleted.
  The function has a time limit; a very large company may need its export split (not built).
- `customer_data_export(customer)` (needs `customers.export`) returns every row naming one customer.
- `undo_audit_change(audit id)` puts back the fields of one logged change, or inserts a removed record from
  `details.before`; `fn_undo_permissions` lists the tables and permissions, `fn_undo_protected` the columns never put back.
- `restore_from_export(branch, table, rows jsonb, apply)` (migration `20261231079`, not in a release yet) takes one
  batch (at most 1000) of one kind's rows from an export ZIP, as the app reads them
  (`src/services/restoreFromExport.ts`, `src/components/export/RestoreFromZipPanel.tsx`). It needs `export.data` and
  one of `fn_undo_permissions(table)`. A row is written only to a branch of the caller's company where the caller
  has both; other rows, and rows whose id belongs to a record of another branch or company, are counted
  (`other_branch`) and never compared, so nothing about other shops' records can be learnt. Every row needs `id` and
  `business_id`; an id twice is refused. Cells are text: empty is null (empty text where the column can't be null,
  or where the shop has empty text), JSON and list columns are read from their JSON text, booleans in any case. A
  value that can't be read names its column; a long number Excel turned into `2.5E+11` or a date not written as
  `2026-01-31` is refused. Only the columns in the file are compared and written (`unknown_columns` lists keys that
  aren't columns). Never set from a file, besides `fn_undo_protected`: `fn_restore_skipped` (merges, `erased_at`,
  account numbers, stamps); `tier` only with `loyalty.adjust`; `deleted_at` can be cleared (bringing a removed
  record back) but not set, and for customers only with `customers.delete`. Erased customers are skipped
  (`erased`). Links go only to records of the same company (or of the same file). The rows go through
  `fn_restore_merge`, shared with the operator's `backup_restore_company_merge`: changed rows are updated before
  missing ones are inserted, nothing is deleted. Check (`apply` false) runs the same writes and rolls them back, so
  a clash (a used code, a missing required value) shows at Check; `changed_columns` says how many records change in
  each column. It doesn't bypass maintenance windows. Tests: `supabase/tests/records/restore_from_export_test.sh`.

### 14.3 Runbooks

| Topic | Document |
|---|---|
| First-time owner settings | [docs/operations/owner-setup.md](../../docs/operations/owner-setup.md) |
| Accounts and ownership | [docs/operations/accounts-and-ownership.md](../../docs/operations/accounts-and-ownership.md) |
| Google sign-in | [docs/operations/google-sign-in.md](../../docs/operations/google-sign-in.md) |
| Backup and restore | [docs/BACKUP_AND_RESTORE_RUNBOOK.md](../../docs/BACKUP_AND_RESTORE_RUNBOOK.md) |
| Hosting | [docs/HOSTING_CLOUDFLARE.md](../../docs/HOSTING_CLOUDFLARE.md) |
| Cost | [docs/infrastructure/cost-management.md](../../docs/infrastructure/cost-management.md) |
| Release safety | [docs/deployment/release-safety.md](../../docs/deployment/release-safety.md) |
| Daraja | [docs/operations/daraja-integration-report.md](../../docs/operations/daraja-integration-report.md) |
| Open work | [docs/TO_FINISH.md](../../docs/TO_FINISH.md) |

### 14.4 Common developer faults

| Symptom | Check | Command or place to look |
|---|---|---|
| A table is visible in the database but the app shows nothing | The `GRANT` to `authenticated` is missing | `bash scripts/check-live-grants.sh` |
| A migration applied but its change is missing | The applied version may be a stale draft | `node scripts/check-migrations.mjs`, then compare with the file |
| Sales stuck as waiting | Server-side sync issues, and the outbox on the device | Table `sale_sync_issues`; the device's outbox |
| Payments not matched | Callback inbox and till events | Tables `daraja_callbacks`, `mpesa_till_payment_events` |
| Email not arriving | Queue status, provider reports, scheduler | Table `email_outbox`, table `email_events`, job `email-drain` |
| Database tests fail after a change | The money and permission tests | `bash scripts/run-db-tests.sh` (against the test database only) |

### 14.5 Escalation

1. Check Section 14.4 and the [User Guide](02-user-guide.md) troubleshooting table.
2. Look at the operator's Telegram alerts and the console's **Problem reports**. Most faults show there first.
3. Developer: Dennis Kimanthi Gitonga, Codensons (kimanthidennis02@gmail.com). Owner decisions and
   account changes go to the owner, because only the owner can change the Supabase, hosting and payment
   accounts.
4. A live fault that touches money, or a suspected data loss, is handled as an incident: stop releases
   (do not run `npm run promote`), note the time, and restore from backup only after the owner agrees.

## 15. Development rules

- Read CLAUDE.md before any change. It holds the owner's rules on money, numbers, permissions, components
  and the finishing rule.
- A change that is not fully live gets a numbered *To finish* list in `docs/TO_FINISH.md` and in the reply.
- Do not commit AI attribution lines. Commit messages follow `type: description` (`feat:`, `fix:`, `chore:`,
  `docs:`, `wip:`).
- Generated reference files (documentation/current/generated/) are regenerated, not edited.
