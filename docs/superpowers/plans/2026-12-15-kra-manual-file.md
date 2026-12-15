# KRA manual monthly file + DigiTax add-on: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every business gets a live, KRA-ready monthly tax record and an iTax-layout Excel file. Sending sales to KRA in real time becomes the paid add-on `kra_auto`, through DigiTax only.

**Architecture:** Triggers on `transaction_items` and `credit_note_lines` write insert-only rows into `kra_tax_lines`, in every mode. `kra_tax_months` records which months are submitted and locked. A new edge function, `kra-month-file`, builds the xlsx from those lines on request. The existing provider queue (`kra_etims_receipts` and its drain) runs only when the add-on is active, and DigiTax is its only provider.

**Tech Stack:** Postgres migrations (plpgsql, RLS, `has_permission`, `has_module`), Supabase edge functions (Deno, `npm:exceljs`), React + TypeScript app, bash SQL tests (`supabase/tests/promotions/lib.sh`), `deno test`, `npm test` (`src/test/runTests.ts`).

**Spec:** `docs/superpowers/specs/2026-12-15-kra-manual-file-design.md`

**Where to work:** the worktree `../ISMS-kra` on branch `kra-etims`. Not `main`.

## Global Constraints

- Money is `numeric(14,2)` and goes through `formatMoney` / `roundMoney`. Quantities are `numeric(p,1)` and use `NumberInput decimals={QTY_DECIMALS}`.
- The tax month is the sale's time in `Africa/Nairobi`: `date_trunc('month', ts AT TIME ZONE 'Africa/Nairobi')::date`.
- `kra_tax_lines` is insert-only. A correction is a new row; no row is ever updated or deleted.
- Permissions: `kra.view` (see months, download) and `kra.manage` (tax settings, submit, reopen). Both are core, not add-on-gated. The add-on module is `kra_auto`.
- Every new table has RLS, `GRANT SELECT ... TO authenticated` and `GRANT ALL ... TO service_role`. Run `bash scripts/check-live-grants.sh` after pushing.
- Receipts show KRA wording or a QR code only when the provider signed the sale (unchanged).
- UI uses shared components only (`SearchableDropdown`, `Input`, `NumberInput`, `Segmented`, `Switch`, `Loader`).
- The KRA PIN format is `^[AP][0-9]{9}[A-Z]$`.
- The default TOT rate is `1.50` (percent), editable per business.
- New migrations are numbered after the last file on the branch once test is merged in (checked in Task 1). This plan calls them `<N1>` (tax lines) and `<N2>` (add-on).
- Commits: no Claude or Anthropic credit lines (CLAUDE.md).

## Review Focus

1. **An offline sale that syncs after its month was submitted.** It keeps its real date, gets `late = true`, and appears on the next open month's Corrections sheet. It is never added to the submitted month. (Tested in Task 3.)
2. **A sale at 23:30 on the last day of the month, Kenya time** (20:30 UTC). It belongs to that month, not the next one. (Tested in Task 3.)
3. **A credit note in a later month than its sale.** The negative lines go in the credit note's month and carry the original invoice number and date. (Tested in Task 3.)
4. **A product's VAT type changed in the middle of a month.** Earlier lines keep the type they were sold with, from `transaction_items.vat_type`. (Tested in Task 3.)
5. **A month with more than 1,000 lines.** The file contains every line, because the function reads in pages or through one SQL aggregate, never one capped request. (Tested in Task 5.)

---

### Task 1: Bring `kra-etims` up to date and record the baseline

**Files:** none new.

- [ ] **Step 1:** In `../ISMS-kra`, run `git fetch origin && git merge origin/test`. Resolve conflicts, keeping both sides' migrations.
- [ ] **Step 2:** Run `ls supabase/migrations | tail -3`. Set `<N1>` and `<N2>` to the next two numbers and use them in every later task.
- [ ] **Step 3:** Rebuild the test DB and run the existing KRA tests:
  `C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/promotions/rebuild.sh && C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/kra/kra_queue_test.sh`, then `npm test`.
  Expected: all pass. Fix anything the merge broke before going on.
- [ ] **Step 4:** Commit the merge.

### Task 2: Tax status, buyer PIN and the new VAT rule

**Files:**
- Create: `supabase/migrations/<N1>_kra_tax_lines.sql` (part 1 of this migration; Task 3 adds to the same file)
- Create: `supabase/tests/kra/kra_tax_profile_test.sh`

**Interfaces:**
- Produces: table `kra_tax_profile(business_id uuid PK → businesses, vat_registered boolean NOT NULL DEFAULT false, kra_pin text CHECK (kra_pin ~ '^[AP][0-9]{9}[A-Z]$'), tot_rate numeric(5,2) NOT NULL DEFAULT 1.50, updated_at timestamptz)`, plus a CHECK that `NOT vat_registered OR kra_pin IS NOT NULL`.
- Produces: column `customers.kra_pin text` with the same format CHECK (nullable).
- Produces: RPC `kra_save_tax_profile(p_business_id uuid, p_vat_registered boolean, p_kra_pin text, p_tot_rate numeric) RETURNS void`, which checks `has_permission(p_business_id, 'kra.manage')`.
- Produces: `vat_allowed(p_business_id uuid)` now returns `vat_registered` from `kra_tax_profile`, and false when there is no row.
- Produces: permissions `kra.view` and `kra.manage`, added to the role defaults: Owner and Admin get both, Manager gets `kra.view`. Seed them the same way `20261231021_addon_permissions.sql` does, but as core permissions with no module row.

- [ ] **Step 1: Write the failing test** `kra_tax_profile_test.sh`, using `lib.sh`'s `eq` / `sql` / `as`:
  - `vat_allowed` is `f` for a business with no profile.
  - After `kra_save_tax_profile(B1, true, 'P051234567X', 1.5)` as owner, `vat_allowed` is `t`.
  - Saving `true` with a null PIN gives an error that contains `kra_pin`.
  - The PIN `'12345'` is refused.
  - A till sale with `tax > 0` succeeds once the business is VAT registered and **no** `kra_etims_settings` row exists.
  - The cashier calling `kra_save_tax_profile` gets `permission denied`.
- [ ] **Step 2:** Run it after `rebuild.sh`. Expected: FAIL, because `kra_tax_profile` doesn't exist.
- [ ] **Step 3:** Write the migration part, the RPC and the `vat_allowed` rewrite. Keep its signature, `OWNER TO postgres` and the grants, exactly as in `20261121001_shop_features.sql:697`.
- [ ] **Step 4:** Run the test. Expected: PASS. Also run `kra_queue_test.sh` and `supabase/tests/sales/product_vat_test.sh`; both should still pass.
- [ ] **Step 5:** Commit.

### Task 3: Tax lines and months (the live record)

**Files:**
- Modify: `supabase/migrations/<N1>_kra_tax_lines.sql` (part 2)
- Create: `supabase/tests/kra/kra_tax_lines_test.sh`

**Interfaces:**
- Consumes: `kra_tax_profile`, `customers.kra_pin` (Task 2), and `transaction_items.vat_type` (`20261231058`).
- Produces: table `kra_tax_lines` with columns: `id uuid PK`, `business_id`, `branch_id uuid NULL`, `kind text CHECK (kind IN ('sale','credit_note'))`, `source_id uuid` (the transaction or credit note), `source_line_id uuid UNIQUE` (the transaction_item or credit_note_line), `doc_number text` (receipt `TXN-…` or credit note number), `occurred_at timestamptz`, `tax_month date`, `customer_name text`, `customer_pin text`, `product_id uuid`, `item_name text`, `quantity numeric(14,1)`, `unit_price numeric(14,2)`, `vat_type text CHECK (vat_type IN ('A','B','C','E'))`, `taxable numeric(14,2)`, `vat numeric(14,2)`, `total numeric(14,2)`, `orig_doc_number text`, `orig_date date`, `late boolean NOT NULL DEFAULT false`, `created_at timestamptz DEFAULT now()`. Credit note lines are stored **negative**.
- Produces: table `kra_tax_months(business_id, tax_month date, status text CHECK (status IN ('open','submitted')) DEFAULT 'open', submitted_by uuid, submitted_at timestamptz, file_path text, totals jsonb, reopened_reason text, PRIMARY KEY (business_id, tax_month))`.
- Produces: `kra_month_totals(p_business_id uuid, p_month date) RETURNS jsonb` with the keys `{by_type:{A|B|C|E:{taxable,vat,total}}, sales_count, credit_notes_count, credit_notes_total, net_total, missing_pin_count, late_count, tot_due}`. It counts lines with `tax_month = p_month AND NOT late`, plus late lines that are not yet reported: `late AND tax_month < p_month AND reported_month = p_month`. To support this, add a column `reported_month date NOT NULL`, which is the first open month on or after `tax_month`, set at insert. Use `reported_month` everywhere the file and screen ask "which month is this line filed in".
- Produces: `kra_submit_month(p_business_id uuid, p_month date, p_file_path text) RETURNS jsonb` (`kra.manage`; refuses if `p_month >= current month in Nairobi`; stores `totals = kra_month_totals(...)`) and `kra_reopen_month(p_business_id uuid, p_month date, p_reason text) RETURNS void` (business owner or admin only; reason at least 5 characters; writes `audit_log`).
- Triggers: `AFTER INSERT ON transaction_items` and `AFTER INSERT ON credit_note_lines`, both `SECURITY DEFINER`. The amounts:
  - For a sale item: `total` is the line amount after discount.
  - `vat` uses the rate of the line's `vat_type` (`B` 16%, `E` 8%, `C`/`A` 0), but **only** when `vat_allowed`, and otherwise 0. VAT is included in the price, so `vat = total * rate / (100 + rate)` and `taxable = total - vat`, both rounded to 2 dp. Reuse whatever the VAT-per-product migration `20261231058` already does for this, rather than a second formula.
  - For a credit note line: take `line_net`, `line_vat` and `line_total`, negated. The VAT type comes from the linked `transaction_items.vat_type`. The original doc and date come from the linked transaction.
  - `late` is true when `kra_tax_months` has `submitted` for the line's `tax_month`.
- RLS: `SELECT` on both tables for `has_permission(business_id, 'kra.view')`. Writes only through the triggers and RPCs.
- Backfill: insert lines for `transaction_items` and `credit_note_lines` from the first day of the current Nairobi month onwards (`ON CONFLICT (source_line_id) DO NOTHING`).

- [ ] **Step 1: Write the failing test** `kra_tax_lines_test.sh`. Each case is one `eq`:
  - A 2 × Bread (50.00, type B) sale on a VAT-registered business gives 1 line: `total 100.00, vat 13.79, taxable 86.21`.
  - The same sale on a non-VAT business gives `vat 0.00`.
  - A sale with `"timestamp"` `'2026-11-30 20:30:00+00'` gets `tax_month 2026-11-01`. One at `'2026-11-30 21:30:00+00'` gets `2026-12-01`.
  - Change Bread to `vat_type 'A'` after a sale: the earlier line still says `B`.
  - Refunding one Bread in a later month gives a line with `kind credit_note, total -50.00`, the credit note's month, and `orig_doc_number` equal to the sale's receipt number.
  - After `kra_submit_month(B1, '2026-11-01', 'kra/2026-11.xlsx')`, a backdated (offline) sale dated `2026-11-15` gets `late t, reported_month 2026-12-01`, and the November `totals` stored in `kra_tax_months` stay unchanged.
  - `kra_submit_month` for the current month is refused.
  - The cashier (no `kra.view`) reads 0 rows from `kra_tax_lines`.
  - Rows can't be updated: `update kra_tax_lines set total=0` as owner gives `permission denied`.
  - **Matches Finances:** `kra_month_totals(B1, month)->>'net_total'` equals the sum of that month's `transactions.final_total` minus `credit_notes.total`, read the same way the Finances screen reads them. Find that source in `src/features/FinanceView.tsx` and use the same server function or view in the test.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Write part 2 of the migration.
- [ ] **Step 4:** Run this test, then `kra_tax_profile_test.sh`, `kra_queue_test.sh` and `supabase/tests/permissions/permissions_test.sh`. Expected: all PASS.
- [ ] **Step 5:** Commit.

### Task 4: `kra_auto` add-on and DigiTax as the only provider

**Files:**
- Create: `supabase/migrations/<N2>_kra_auto_addon.sql`
- Modify: `supabase/functions/kra-etims/index.ts`, `conn.ts`. Delete: the OSCU-only code in `etims.ts`, keeping only what `digitax*.ts` import.
- Modify: `supabase/tests/kra/kra_queue_test.sh`, `supabase/tests/functions/kra_etims_test.ts`, `kra_etims_cases.json` (drop the OSCU cases).

**Interfaces:**
- Produces: `plan_modules` row `('kra_auto', 'KRA eTIMS automatic', 'advanced', true, 140)`, left unpriced (`addon_pct` NULL) until the owner sets it in Pricing maths. Add it to no plan's `modules`.
- Produces: the `kra_etims_settings.provider` CHECK becomes `provider = 'digitax'`, with default `'digitax'`. Existing `'kra'` rows (test-only data) are deleted along with their secrets.
- Produces: `fn_kra_queue_sale`, `fn_kra_queue_stock` and `fn_kra_queue_credit_note` queue only when `has_module(business_id, 'kra_auto')`. `run_kra_drain` still drains rows that are already queued, even after the add-on lapses.
- Produces: the `kra-etims` function's `connect` action refuses with `addon_required` without `kra_auto`. The provider is picked through `getProvider(settings): Provider` in `conn.ts`, where `Provider = { sendSale, sendCreditNote, syncItem, adjustStock, poll }` and `digitax` is the only one.

- [ ] **Step 1: Update the tests first.** In `kra_queue_test.sh`:
  - A connected business **without** the module queues nothing, but still gets its `kra_tax_lines`.
  - With `kra_auto` in its tenant's add-ons, it queues.
  - After the module is removed, an already-queued row is still returned by `fn_kra_claim_batch`.
  - Inserting a settings row with `provider='kra'` fails.
  In `kra_etims_test.ts`, `connect` without the add-on returns `addon_required`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Write the migration and the function changes. Delete the OSCU paths.
- [ ] **Step 4:** Run `kra_queue_test.sh`, `deno test supabase/tests/functions/kra_etims_test.ts supabase/tests/functions/digitax_test.ts`, and `bash supabase/tests/kra/digitax_end_to_end.sh` (it makes real DigiTax test calls, using the key in `~/denso-secrets/test/digitax.txt`). Expected: all PASS.
- [ ] **Step 5:** Commit.

### Task 5: The monthly Excel file (`kra-month-file`)

**Files:**
- Create: `supabase/functions/kra-month-file/index.ts` (HTTP: auth, permission, data, response)
- Create: `supabase/functions/kra-month-file/workbook.ts` (pure: data in, xlsx bytes out)
- Create: `supabase/functions/kra-month-file/itax_columns.ts` (the iTax headers, in one place)
- Create: `supabase/tests/functions/kra_month_file_test.ts`
- Modify: `supabase/config.toml` (add the function entry, like the `kra-etims` one)

**Interfaces:**
- Consumes: `kra_tax_lines` (read by `reported_month`), `kra_month_totals`, `kra_tax_profile`, `kra_submit_month` (Task 3).
- Produces: `POST kra-month-file {business_id, month: 'YYYY-MM', submit?: boolean}`.
  - It checks the user's JWT, then `has_permission` with `kra.view`, or `kra.manage` when `submit` is set, using `requirePermission`.
  - It returns `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, with file name `KRA-<business-slug>-<YYYY-MM>.xlsx`.
  - When `submit` is true, it uploads to `business-files/<business_id>/kra/<YYYY-MM>.xlsx`, calls `kra_submit_month`, and returns `{file_path}` as JSON.
  - For a submitted month without `submit`, it returns the **stored** file, never a rebuilt one.
- Produces: `buildKraWorkbook(input: KraMonthInput): Promise<Uint8Array>`, where
  `KraMonthInput = { business: {name, pin|null, vatRegistered, totRate}, month: 'YYYY-MM', totals: <kra_month_totals json>, registeredSales: InvoiceRow[], unregisteredByType: Record<'A'|'B'|'C'|'E', {taxable, vat, total}>, creditNotes: CreditRow[], corrections: LineRow[] }`. Lines are grouped per invoice (`doc_number`) for the registered-buyer sheet. A buyer counts as registered when `customer_pin` is not null.
- Sheets, in order: `Summary`, `Sales - registered buyers`, `Sales - unregistered buyers`, `Credit notes`, `Corrections`. Money cells use the number format `#,##0.00`. A TOT business's Summary shows `Gross turnover` and `TOT due` (`net_total * tot_rate / 100`, 2 dp), and has no VAT rows.
- The lines are read in pages of 1,000 until a page comes back short.

- [ ] **Step 1: You (owner):** download the current VAT3 return Excel template from iTax (Returns → File Return → VAT → download the template). Save it anywhere (for example `~/Downloads`) and give its path. Copy the exact headers of the "sales to registered persons" and "sales to non-registered persons" sheets into `ITAX_REGISTERED_COLUMNS` and `ITAX_UNREGISTERED_COLUMNS` in `itax_columns.ts`. Until this is done, the file uses the spec's provisional order (buyer PIN, buyer name, invoice date, invoice number, description, taxable value, VAT), and `itax_columns.ts` carries the comment `PROVISIONAL: not yet checked against the iTax template`.
- [ ] **Step 2: Write the failing test** `kra_month_file_test.ts` (pure, using `buildKraWorkbook` and reading the result back with exceljs):
  - The sheet names come out in the order above.
  - With 2 invoices with PINs and 3 without, the registered sheet has 2 data rows, and the unregistered sheet's type B row has the sum of the 3.
  - Header row 1 of the registered sheet equals `ITAX_REGISTERED_COLUMNS`.
  - A credit note row shows a negative taxable value, plus the original invoice number and date.
  - A TOT business with `net_total 10000.00` and rate `1.50` shows `TOT due 150.00`, and the Summary has no cell containing "VAT".
  - With 2,500 lines, every line is counted: the registered sheet's row count plus the invoices summed into the unregistered rows equals 2,500.
  - Money cells have `numFmt '#,##0.00'`.
- [ ] **Step 3:** Run `deno test supabase/tests/functions/kra_month_file_test.ts`. Expected: FAIL.
- [ ] **Step 4:** Write `workbook.ts` and `itax_columns.ts`, then `index.ts`.
- [ ] **Step 5:** Run the test again. Expected: PASS. Then serve the function locally against the test DB from Task 3. Download a month and check that the file opens in LibreOffice (`libreoffice --headless --convert-to csv` on it exits 0).
- [ ] **Step 6:** Commit.

### Task 6: App screens

**Files:**
- Modify: `src/features/settings/connections/KraSetup.tsx` (rewritten as "KRA" settings), `src/features/settings/connections/KraStatusBanner.tsx`, `src/features/settings/sections.ts`
- Create: `src/features/finance/KraMonthsTab.tsx`; modify: `src/features/FinanceView.tsx` (adds the tab, shown with `kra.view`)
- Modify: `src/services/kra/kraService.ts`, `src/services/kra/vat.ts` (`useVatPercent` now follows `vat_registered`)
- Modify: the customer edit form (find it with `grep -rn "customer_profile\|full_name" src/features/customers`). Add an optional "KRA PIN" `Input`.
- Modify: `src/components/plan/PlanChooser.tsx:171` (the line becomes "…staff and KRA monthly file"), and any add-on list that shows `kra_auto`.
- Modify: `src/utils/permissions.ts` (adds `kra.view` and `kra.manage` with plain labels)
- Create: `src/test/kraTaxTests.ts`; register it in `src/test/runTests.ts`

**Interfaces:**
- Consumes: `kra_save_tax_profile`, `kra_month_totals`, `kra_reopen_month`, `kra-month-file`.
- Produces in `kraService.ts`:
  - `isValidKraPin(pin: string): boolean`
  - `kraMonthLabel(month: string): string` (`'2026-11'` → `'November 2026'`)
  - `currentKraMonth(now?: Date): string` (Nairobi time)
  - `canSubmitMonth(month: string, now?: Date): boolean`
  - `downloadKraMonth(businessId, month): Promise<Blob>`
  - `submitKraMonth(businessId, month): Promise<string>`
  - `saveTaxProfile(...)`

The screens:
- **Settings → KRA:**
  - Tax status: `Segmented` "Turnover Tax" / "VAT registered".
  - KRA PIN: `Input`, required when VAT registered.
  - TOT rate: `NumberInput` with 2 decimals, shown for Turnover Tax only.
  - Mode: "Manual monthly file", always available. "Automatic" shows only with `kra_auto`, and leads into the existing DigiTax connect steps. Without the add-on, a line points to Plans.
  - One line of copy: "A monthly file helps you file your return. It is not an eTIMS invoice; customers who need one can get it from KRA's eTIMS app, or turn on Automatic."
- **Finance → KRA:**
  - Month rows show month, status, sales, credit notes, VAT (hidden for TOT), and net.
  - The current month refreshes through Realtime on `kra_tax_lines` inserts for the business.
  - Each row has "Download". "Mark as submitted" appears only when `canSubmitMonth` allows and the user has `kra.manage`, and it asks for confirmation first.
  - A submitted month shows "Submitted <date> by <name>". Owners and admins also get "Reopen", which needs a reason.
  - "Late lines from earlier months: n" shows when that count is above 0.

- [ ] **Step 1: Write the failing test** `kraTaxTests.ts`:
  - `isValidKraPin('P051234567X') === true` and `isValidKraPin('p051234567x') === false`.
  - `currentKraMonth(new Date('2026-11-30T21:30:00Z')) === '2026-12'`.
  - `canSubmitMonth('2026-12', new Date('2026-12-15T10:00:00Z')) === false` and `canSubmitMonth('2026-11', same) === true`.
  - `kraMonthLabel('2026-11') === 'November 2026'`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Write the helpers, then the screens.
- [ ] **Step 4:** Run `npm test`, `npx tsc --noEmit` and `npm run build`. Expected: all clean. Then use the `run` skill: open Settings → KRA and Finance → KRA against the test DB, make a sale, see the current month's total move, and download the file.
- [ ] **Step 5:** Commit.

### Task 7: Documents and the To finish list

**Files:** whatever this search finds: `grep -rln -i "etims\|KRA" documentation/public documentation/current README.md`. Also `docs/TO_FINISH.md`.

- [ ] **Step 1:** Update each matching document:
  - The KRA monthly file is in every plan.
  - Automatic mode is a paid add-on through DigiTax.
  - VAT is allowed once a shop is marked VAT registered.
  - A monthly file is not an eTIMS invoice.
  - Bump each edited document's version line and date. Keep prices and URLs out of `documentation/public/`.
- [ ] **Step 2:** Run `python3 documentation/tools/generate_reference.py`, `python3 documentation/tools/build_current_pdf.py` and `python3 documentation/tools/build_public_pdf.py`. Expected: they exit 0, and `git status` shows the PDFs changed.
- [ ] **Step 3:** Add a dated section at the top of `docs/TO_FINISH.md` with these steps:
  1. **You:** give the iTax VAT3 template (Task 5, Step 1), if it is still provisional.
  2. Merge `kra-etims` into `test`, then let CI apply the migrations. Check with `bash scripts/check-live-grants.sh`.
  3. Deploy with `npx supabase functions deploy kra-month-file` (and redeploy `kra-etims`).
  4. On Denso Test: mark the business VAT registered, make 3 sales and 1 refund, open Finance → KRA, and download. The file should list them.
  5. **You:** set the `kra_auto` price in Pricing maths once DigiTax quotes.
  6. Promote to live.
- [ ] **Step 4:** Commit.

---

## Self-review notes

- **Spec coverage:**
  - Settings → Task 2 and Task 6.
  - Tax lines and months → Task 3.
  - The file → Task 5.
  - The screen → Task 6.
  - The add-on and lapse → Task 4.
  - Removing direct KRA → Task 4.
  - Backfill → Task 3.
  - Docs → Task 7.
- **The spec's "kind void" is dropped:** cancelled and fixed sales already produce credit notes (`20261231059` header), so `sale` and `credit_note` cover them.
- **One addition to the spec:** `reported_month`, so a late line has one place it is filed.
