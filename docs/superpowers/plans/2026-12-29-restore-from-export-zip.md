# Bring back records from an export ZIP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A business owner picks a full-export ZIP on their device and brings back missing or changed records (products, customers, suppliers, staff details, recipes, categories, zones, assets), with a preview first.

**Architecture:** The app unzips the export with fflate, parses `csv/<table>.csv`, and sends rows in batches of 500 to a new `SECURITY DEFINER` RPC `restore_from_export`. The RPC checks permission per branch, loads the rows into a temp table and runs the merge that `backup_restore_company_merge` already uses, refactored into one shared helper that only touches the columns the CSV carries.

**Tech Stack:** Postgres (plpgsql migrations), React + TypeScript, fflate, bash DB tests (`supabase/tests/promotions/lib.sh`), `npm test` (`src/test/runTests.ts`).

**Spec:** `docs/superpowers/specs/2026-12-29-restore-from-export-zip-design.md`

## Global Constraints

- Restorable kinds only, in this order: `delivery_zones suppliers product_categories expense_categories petty_cash_categories business_assets products customers employees recipes` (`COMPANY_TABLES`, `scripts/db-backup.sh:422`).
- Never sales, payments, purchases, stock, books, debts, points, balances, PINs, roles, logins, ids or branch (`fn_undo_permissions`, `fn_undo_protected`, `20261231028_bring_back.sql:102-128`).
- The caller needs `export.data` **and** one of `fn_undo_permissions(table)` in the row's branch, checked in the database.
- Nothing now in the business is deleted; changed rows are updated before missing ones are inserted.
- Columns missing from the CSV are never set to empty.
- Respect maintenance windows: the user RPC never sets `isms.maintenance_bypass` (the `fn_guard_maintenance` trigger then blocks writes as usual).
- Screens use the shared components (Checkbox, Loader, buttons); a hidden file input behind a button is fine, as in `src/components/shared/UnifiedUploader.tsx`.
- Every change is visible in the Audit Log (the existing audit trigger, run as the caller).
- Copy rules: short descriptions, no sparkles or gradients; money and quantity rules don't apply (no amounts are shown).
- Never credit Claude in commits.

## Review Focus

1. **A ZIP edited in Excel** (quotes, commas, line breaks inside cells, `TRUE` in place of `true`, a re-saved file without the byte-order mark): it should parse, or the kind should fail with a plain message, never half-write. Test: `parseCsv` cases in Task 2; a DB test for a bad value giving a readable error in Task 1.
2. **A ZIP from another company, or with a branch the person isn't in**: those rows are counted as `other_branch` and never written. Test in Task 1.
3. **Customers merged into another customer** (`merged_into_id`) spread across batches: the link must not be emptied because the parent sits in a later batch. `orderRows` puts rows without the link first. Test in Task 2.
4. **An old ZIP from before a column existed, or with a column that has since been dropped**: unknown columns are ignored, missing columns are left as they are. Test in Task 1.
5. **Pressing Bring back twice, or bringing back the same ZIP again**: the second run finds 0 missing and 0 changed. Test in Task 1.

---

### Task 1: Database: shared merge helper and `restore_from_export`

**Files:**
- Create: `supabase/migrations/20261231079_restore_from_export.sql`
- Create: `supabase/tests/records/restore_from_export_test.sh`
- Modify: `supabase/tests/permissions/permissions_test.sh` (the new RPC: owner yes, cashier no)

**Interfaces:**
- Produces: `public.fn_restore_merge(p_table text, p_tenant_id uuid, p_apply boolean, p_cols text[], p_bypass boolean) RETURNS jsonb`. Reads `pg_temp.restore_in`. `p_cols` NULL = every column (the backup tool). Otherwise only these columns (always plus `id`, `business_id`) are compared, updated and inserted. Same body as `backup_restore_company_merge` in `20261231075` otherwise; it sets the bypass only when `p_bypass`.
- Produces: `public.backup_restore_company_merge(p_table, p_tenant_id, p_apply)` re-created as `fn_restore_merge(p_table, p_tenant_id, p_apply, NULL, true)`. Grants stay unchanged (service_role only).
- Produces: `public.restore_from_export(p_business_id uuid, p_table text, p_rows jsonb, p_apply boolean) RETURNS jsonb`, `SECURITY DEFINER`, `SET search_path = ''`, EXECUTE to `authenticated` only. The result is `{table, missing, changed, inserted, updated, links_cleared, other_branch, unknown_columns}`.
- `restore_from_export` rules:
  - It refuses unless `p_rows` is a JSON array of at most 1000 objects, `fn_undo_permissions(p_table)` is not NULL, and the caller `has_permission(p_business_id, 'export.data')`.
  - Tenant = `p_business_id`'s tenant. A row is kept only if its `business_id` belongs to that tenant and the caller has `export.data` and one of `fn_undo_permissions(p_table)` there. Every other row counts in `other_branch`.
  - Columns = the union of the row keys that are real non-generated columns of `p_table`. Keys that aren't columns go into `unknown_columns`.
  - Loading: `CREATE TEMP TABLE restore_in (LIKE public.<table> INCLUDING DEFAULTS) ON COMMIT DROP`, then `INSERT … SELECT * FROM jsonb_populate_recordset(NULL::public.<table>, <converted rows>)`. Conversion of each value: `""` becomes JSON null; for `json`/`jsonb`/array columns, a string value is replaced by its parsed JSON (`(v #>> '{}')::jsonb`); booleans are lower-cased. A value that won't cast raises `'<table>: <column> has a value that can''t be read (<value>)'`.
  - Then it returns `fn_restore_merge(p_table, tenant, p_apply, cols, false)` plus `other_branch` and `unknown_columns`.

- [ ] **Step 1: Write the failing test** `restore_from_export_test.sh` (header and `source` as in `supabase/tests/exports/data_exports_test.sh`). Use `B1` and product `P1` from the fixtures. Assertions:
  - `has "a cashier can't" "$(as cash "select restore_from_export('$B1','products','[]',false)")" "does not allow"`
  - `has "sales are refused" "$(as owner "select restore_from_export('$B1','transactions','[]',false)")" "not restored this way"`
  - Preview of `[{id:P1, business_id:B1, name:"Soap", price:"999"}]` with P1's real price ≠ 999: `changed` = `1`, and the price is unchanged after the call.
  - Apply the same row: `updated` = `1`. P1's price is 999, and P1's `stock` and `cost` are unchanged (column not in the CSV).
  - A missing product `{id:new, business_id:B1, name:"Gone soap", price:"80", stock:"7"}` gives `inserted` = `1`. It exists, and its stock is the default, not 7.
  - Running the same rows again: `missing` = `0` and `changed` = `0`.
  - A row for a branch of another tenant (the test creates tenant + business `b9000000-…`): `other_branch` = `1`, and no row exists there.
  - A key `old_column`: `unknown_columns` contains `old_column` and the call still succeeds.
  - `price:"abc"` gives an error containing `price has a value that can't be read`.
  - `has "only for the server" "$(as owner "select backup_restore_company_merge('products', gen_random_uuid(), false)")" "permission denied"`
  - Audit: `select count(*) from audit_logs where record_id = P1 and table_name='products'` went up by 1 after the apply.
- [ ] **Step 2: Run it and check that it fails.** `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh && C=supabase_db_isms-seedtest bash supabase/tests/records/restore_from_export_test.sh`. Expected: FAIL, `function restore_from_export … does not exist`.
- [ ] **Step 3: Write the migration** with the helper, the re-created `backup_restore_company_merge` and `restore_from_export` as described under Interfaces. Header comment in the style of `20261231075`, plus a commented `DROP` line for rollback.
- [ ] **Step 4: Run the new test, `bring_back_test.sh`, `restore_company_links_test.sh` and `permissions_test.sh`.** Expected: all pass, 0 FAIL. The old tests prove the backup tool still behaves the same.
- [ ] **Step 5: Commit.** `git add supabase/migrations/20261231079_restore_from_export.sql supabase/tests/records/restore_from_export_test.sh supabase/tests/permissions/permissions_test.sh && git commit -m "feat: restore_from_export brings back edited records from an export ZIP"`

### Task 2: App: read the ZIP and send it

**Files:**
- Modify: `package.json` (add `fflate` as a direct dependency, the version already in `node_modules`)
- Create: `src/services/restoreFromExport.ts`
- Create: `src/test/restoreExportTests.ts`, registered in `src/test/runTests.ts` like `runProductCodeTests`

**Interfaces:**
- Consumes: `restore_from_export` from Task 1.
- Produces:
  - `type RestoreKind = 'delivery_zones' | … | 'recipes'` (the ten, in order)
  - `RESTORE_KINDS: Array<{ kind: RestoreKind; label: string }>` (labels: Delivery zones, Suppliers, Product categories, Expense categories, Petty cash categories, Assets, Products, Customers, Staff details, Recipes)
  - `parseCsv(text: string): Record<string, string>[]`
  - `readExportZip(bytes: Uint8Array): Partial<Record<RestoreKind, Record<string, string>[]>>`, which throws `'This isn\'t a Denso export ZIP.'` when there's no `csv/` folder
  - `orderRows(kind: RestoreKind, rows): rows`
  - `type RestoreCounts = { missing: number; changed: number; inserted: number; updated: number; links_cleared: number; other_branch: number }`
  - `restoreKind(businessId: string, kind: RestoreKind, rows, apply: boolean, onProgress?: (done: number, total: number) => void): Promise<RestoreCounts>`, which batches 500 rows per call, adds up the counts, and stops on the first error (the message goes through `toUserMessage`)

- [ ] **Step 1: Write failing tests** `runRestoreExportTests(runTest)`:
  - `parseCsv` of the exact output of `toCsv` (import from `supabase/functions/export-company/build.ts`) for rows with a comma, a quote, a CRLF inside a cell, a leading space, null and an object gives the same strings back (null → `""`, object → its JSON).
  - `parseCsv` without the BOM and with `\n` line endings gives the same result.
  - `readExportZip(zipSync({ 'csv/products.csv': …, 'csv/transactions.csv': …, 'README.txt': … }))` has the key `products` and no key `transactions`.
  - `readExportZip(zipSync({ 'x.txt': … }))` throws `This isn't a Denso export ZIP.`
  - `orderRows('customers', [{id:'b', merged_into_id:'a'}, {id:'a', merged_into_id:''}])` puts `a` first. Other kinds keep their order.
- [ ] **Step 2: Run them and check that they fail.** `npm test`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `restoreFromExport.ts`. Use `unzipSync` and `strFromU8` from fflate. `restoreKind` calls `getSupabase().rpc('restore_from_export', { p_business_id, p_table, p_rows, p_apply })`.
- [ ] **Step 4: Run them and check that they pass.** `npm test` and `npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit.** `git add package.json package-lock.json src/services/restoreFromExport.ts src/test/restoreExportTests.ts src/test/runTests.ts && git commit -m "feat: read an export ZIP and send its records to restore_from_export"`

### Task 3: Settings card "Bring back from a ZIP", docs and the To finish list

**Files:**
- Create: `src/components/export/RestoreFromZipPanel.tsx`
- Modify: `src/features/SettingsView.tsx:36` (render `<RestoreFromZipPanel businessId={activeBusinessId} />` under `FullExportPanel`, behind the same `export.data` check)
- Modify: `src/features/settings/sections.ts:42` (add `restore bring back zip` to the keywords)
- Modify: `documentation/current/02-user-guide.md`, `documentation/current/03-administration-guide.md` (Export data section), version line and date at the top of each
- Modify: `docs/TO_FINISH.md` (new item at the top)

**Interfaces:**
- Consumes: `RESTORE_KINDS`, `readExportZip`, `orderRows`, `restoreKind`, `RestoreCounts` from Task 2.

- [ ] **Step 1: Build the panel.** The card is styled like `FullExportPanel`. Title: "Bring back from a ZIP". Description: "Put back products, customers and other records from a full export. Nothing now in the shop is removed. Sales, payments, stock, debts and points are never brought back."
  - **Choose ZIP** opens a hidden `<input type="file" accept=".zip">`. If reading fails, the error shows on the card.
  - A `Checkbox` for each kind found in the ZIP, with its row count. All are ticked at first.
  - **Check** runs `restoreKind(…, false)` for each ticked kind, in `RESTORE_KINDS` order, and shows "<label>: N missing, N changed" (plus "N from another branch or company, skipped" when that number is above 0). It shows the shared `Loader` and the progress while it runs.
  - **Bring back** is enabled only after a Check that found something. It asks for confirmation ("Bring back N records? You can undo each one from the Audit Log."), runs with `true` in the same order, and then shows "<label>: N added back, N put back".
- [ ] **Step 2: Try it in the browser** against the test DB (`npm run dev`). Export, delete one product, choose the ZIP, press Check. Expected: "Products: 1 missing". Then Bring back: the product is in Inventory again and the Audit Log shows the entry. Take a screenshot of the card.
- [ ] **Step 3: Update the docs.** In the Export data section of both guides, describe the card, what it never brings back, and that it isn't in a release yet. Then run `python3 documentation/tools/generate_reference.py && python3 documentation/tools/build_current_pdf.py`. Expected: the PDFs are rebuilt without errors.
- [ ] **Step 4: Add the To finish item** at the top of `docs/TO_FINISH.md`: 1. Ship to test with `npm run ship` (CI applies the migration to test). 2. On Denso Test, in Settings > Export data, bring one deleted product back. It should reappear in Inventory and in the Audit Log. 3. Promote with `npm run promote` (CI pushes to live), then `bash scripts/check-live-grants.sh` and the same check on live.
- [ ] **Step 5: Commit.** `git add src/components/export/RestoreFromZipPanel.tsx src/features/SettingsView.tsx src/features/settings/sections.ts documentation/current docs/TO_FINISH.md && git commit -m "feat: Settings > Export data > Bring back from a ZIP"`
