# Bring back records from an export ZIP (design, 2026-12-29)

## Why

A business owner who deletes or spoils products, customers, recipes and the like by mistake can put them back
themselves from a full export (Settings > Export data > Everything, 20261231027), without asking the platform owner
to run `scripts/db-backup.sh restore-company`.

## Goals

- Settings > Export data gets a **Bring back from a ZIP** card.
- The owner picks an export ZIP from the device, ticks the kinds to bring back, sees a preview per kind
  ("12 missing, 3 changed, 2 links emptied"), then presses **Bring back**.
- Missing records are added back; changed ones are put back as they were in the ZIP. Nothing now in the business is removed.

## Non-goals / anti-goals

- Never sales, payments, purchases, stock, books, debts, points, balances (money rules; a ZIP is plain CSV anyone can edit).
- Never PINs, roles, logins, secrets (not in the ZIP anyway) or ids/branch of a record.
- Not copying into another or a new company (rows for branches outside the person's company are refused).
- Uploaded files (pictures) are not restored; a product whose picture was deleted comes back without it.
- Failure even if it works: a hand-edited ZIP that lets someone change what the normal screens would not let them.

## Approaches

- **A. Pick the ZIP file on the device (chosen).** App unzips and parses the CSVs, sends rows in batches to a database
  function that checks permission per kind and branch, and runs the existing merge. Works with any export ever kept.
- B. Only exports still stored on the server (untouched, but deleted after 7 days, so often nothing left to restore from).
- Also considered and dropped by the owner: copying into a new company (id remapping), and everything including sales
  (breaks money rules without signed ZIPs).

## Design

- **Kinds:** the existing restorable set, parents first: delivery_zones, suppliers, product_categories,
  expense_categories, petty_cash_categories, business_assets, products, customers, employees, recipes
  (`COMPANY_TABLES` in `scripts/db-backup.sh`, `fn_undo_permissions`).
- **Database:** a new `SECURITY DEFINER` RPC callable by `authenticated`, e.g. `restore_from_export(p_table, p_rows jsonb, p_apply)`.
  - Refuses unless the caller has `export.data` and one of `fn_undo_permissions(p_table)` (via `has_permission`) in the
    company; refuses kinds outside the list.
  - Keeps only rows whose `business_id` is one of the caller's company branches; counts the rest as "not this company".
  - Loads the rows into `pg_temp.restore_in` and uses the same merge logic as `backup_restore_company_merge`
    (links to gone records emptied, protected columns skipped, changed rows updated before missing ones inserted).
  - **Only the columns present in the CSV** are compared, updated or inserted, so columns left out of the export
    (secret pattern) are never set to empty.
  - CSV text is turned into each column's type on the server (numbers, booleans, dates, jsonb from JSON text,
    arrays from JSON text); an empty cell is null.
  - The audit trigger logs every change, so a restore can be undone from the Audit Log.
- **App:** reads the ZIP with fflate, `csv/<table>.csv` only, strips the byte-order mark, sends batches. Preview calls
  with `p_apply = false`; Bring back with `true`, kinds in parent order. Shared components only (Checkbox, Loader, buttons).
  Says plainly what is never brought back.
- **Docs:** user guide (Export data section) and system doc updated, reference tables regenerated, PDFs rebuilt.

## Left to the builder

Batch size, the exact RPC name and result shape, how the merge logic is shared with `backup_restore_company_merge`
(refactor into one helper vs. a column-list parameter), the error text, and tests
(permissions test for the new RPC; a DB test that a foreign-branch row, a money table and a protected column are refused).
