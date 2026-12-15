# KRA: manual monthly file by default, DigiTax as an add-on

Date: 2026-12-15. Status: design, awaiting owner approval. Builds on branch `kra-etims` (not on test yet).

## Why

A live eTIMS connection costs money (DigiTax charges per business), and most small shops don't need it.
Every business should still come out of the month KRA-ready without paying for a connection.
So the default becomes a free **manual mode**: the app records each transaction's tax information
the moment it happens, as if it were sending it to eTIMS, and gives the owner a tidy Excel file
in iTax's layout to file the monthly return. The live connection becomes a paid **add-on**, through a
middleman provider (DigiTax for now, swappable later). Direct KRA (OSCU) integration is dropped.

## Goals

- Every plan has manual mode. No setup is needed beyond the business's tax status and KRA PIN.
- Every sale, refund (credit note) and void writes its tax lines immediately, so the month's figures
  are always current.
- The owner can download the current month's file at any time, and closed months stay exactly as filed.
- The file follows the iTax VAT return (VAT3) sales sheets for VAT-registered shops, and gives a
  turnover total for Turnover Tax (TOT) shops.
- The add-on sends the same tax lines to DigiTax. There is one record behind both modes.
- The provider sits behind one adapter, so DigiTax can be replaced without touching the tax lines.

## Non-goals

- The app does not file the return in iTax. The owner uploads or copies the file there.
- Manual mode issues no eTIMS invoice. Receipts in manual mode carry no KRA signature, QR code or
  "KRA" wording (the existing receipt rule stays).
- Income tax, PAYE and withholding tax are out of scope.

## Anti-goals (a failure even if it works)

- The app suggests that manual mode makes a receipt a valid eTIMS invoice. It doesn't: since 2024 a
  buyer can only claim an expense against an eTIMS invoice. The Settings screen says this in one line,
  and points to KRA's free eTIMS app, or to the add-on.
- A filed month changes after it was marked submitted.
- Figures in the file differ from Finances or the sales list for the same period (money rule 2).

## Constraints

- Money is `numeric(14,2)` and shown with `formatMoney`. Quantities have one decimal place. Month
  boundaries use Kenya time (EAT, UTC+3).
- Sales can arrive late through the offline outbox. A late sale's tax line still carries its real sale date.
- The app fetches at most 1,000 rows per request, so the file is built on the server.
- Permissions are enforced in the database (`has_permission`). New tables need GRANTs to
  `authenticated` and `service_role`, which `kra_etims_*` lacked once before.
- Documentation rule, finishing rule and secrets rule apply. Use shared components only.

## Approaches considered

- **A. Running tax record, file built on download (chosen by the owner).** The trigger writes tax
  lines per transaction. A screen shows live totals. The xlsx is built on the server on request.
  "Mark as submitted" saves the file and locks the month. The add-on reads the same lines.
- **B. Rewrite the xlsx after every transaction.** Rejected: simultaneous writes from several tills
  overwrite each other, late offline sales force old files to be rewritten, and hundreds of copies pile up.
- **C. Work everything out from the sales at download time.** Rejected: nothing is frozen when the
  sale happens, there is no record to send to the provider, and closed months could drift.

## Design

### Business tax settings (Settings → KRA)

- **Tax status:** "Not VAT registered (Turnover Tax)" or "VAT registered". The KRA PIN is required
  when VAT registered. Validate the format `A123456789Z`.
- **Mode:** "Manual monthly file" (default, every plan), or "Automatic (KRA via provider)", which is
  shown only when the add-on is bought. The provider choice is gone from the UI. The provider is a
  server setting, DigiTax for now.
- **The VAT rule changes:** `vat_allowed(business)` becomes "VAT registered", whether or not a
  connection exists. This replaces the "VAT needs eTIMS" rule (`20261121001_shop_features.sql`
  `vat_allowed`, app `useVatPercent`).

### Tax lines (new table `kra_tax_lines`)

One row per item line of each sale, credit note or void reversal, written by the trigger that
already queues sales and credit notes (`fn_kra_queue_sale`, `fn_kra_queue_credit_note` in
`20261231059`). The trigger runs in **every** mode. Only the provider queue depends on the add-on.

Columns: business, branch, kind (`sale` | `credit_note` | `void`), source id, receipt / credit note
number, `occurred_at` and `tax_month` (both EAT), customer name, customer KRA PIN (nullable),
product id, name, quantity, unit price, `vat_type` (A/B/C/E from `transaction_items.vat_type`),
taxable value, VAT amount, total, the original invoice number and date (for credit notes),
`late` (true when the tax month was already closed on insert), and `created_at`.

Rows are insert-only. A void or refund adds negative lines and never edits old ones (money rule 4).

### Month status (new table `kra_tax_months`)

business, tax month, status `open` | `submitted`, submitted_by, submitted_at, file path,
and the totals saved at submission.

- Submitting is allowed only once the month has ended. It saves the generated file in the
  `business-files` bucket under `kra/<yyyy-mm>.xlsx` and records the totals.
- A line that would land in a submitted month keeps its real date, is flagged `late`, and is
  listed in the **next open month's** "Corrections" sheet. A submitted file never changes.
- Re-opening a submitted month is an admin action with a reason, kept in the audit log.

### The file (new edge function `kra-month-file`, xlsx built on the server)

The function takes the business and month, checks permission `kra.view` (or `kra.manage` to submit),
and returns the xlsx. Its sheets:

1. **Summary.** Business name and PIN, month, tax status, and totals by VAT type (16%, 8%,
   zero-rated, exempt): taxable value, VAT and total. It also shows credit notes, the net, the sale
   and credit note counts, and how many lines lack a buyer PIN. For TOT shops it shows gross
   turnover and the TOT due at the configured rate.
2. **Sales to registered buyers.** One row per invoice that has a buyer PIN, in the iTax VAT3 sales
   column order: buyer PIN, buyer name, invoice date, invoice number, description, taxable value, VAT.
3. **Sales to unregistered buyers.** Totals per VAT type. iTax takes these as totals.
4. **Credit notes.** Each with the original invoice number and date.
5. **Corrections.** Late lines from submitted months.

The exact iTax column headers and order must be copied from the current VAT3 Excel template on
iTax before the sheet is built. They are not written from memory.

### Screen (Finances → KRA tab, permission `kra.view`)

- A list of months: month, status, sales, credit notes, VAT, turnover.
- The current month shows live totals and updates in real time from `kra_tax_lines`.
- Each month has "Download file", plus "Mark as submitted" once it has ended.
- Totals shown here must equal Finances for the same month. A test checks this.

### Automatic add-on

- Add-on key `kra_auto`, priced through the existing add-on pricing (`20261231011`).
- When it's on, the existing queue/drain sends tax lines to the provider (`kra-etims` function,
  DigiTax adapter `digitax.ts` / `digitax_send.ts`).
- Receipts show the KRA signature only when the provider has signed. The monthly file still works,
  and marks each line with its provider status.
- When the add-on lapses, the shop falls back to manual. Queued lines from before the lapse still drain.

### Removing direct KRA

Delete the OSCU code paths (`etims.ts` builders, `KraSetup` direct steps, the `kra` provider
value). Keep one `provider` interface (send sale, send credit note, sync item/stock, poll status),
with DigiTax as its only implementation.

## Left to the builder

- The xlsx library in Deno (SheetJS or exceljs), and the styling of the sheets.
- How to backfill tax lines for sales made before this ships. Suggestion: one migration from
  `transaction_items` / `credit_notes`, starting from the current month.
- Index choices, and Realtime versus polling for the live totals.
- Whether TOT is shown at all for shops that never set a tax status.

## Open questions for the owner

- None blocking. The add-on price comes from DigiTax's quote, and the TOT rate is a setting.
