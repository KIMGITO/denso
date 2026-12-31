# Integrity audit: money, stock, products, books, security (2026-12-31)

Read-only audit. Nothing was changed on live or test. The tests ran on throwaway copies of a
database built from this repo's migrations (local container, databases `audit_db` / `audit_tpl`).

## Status (same day)

All the breaks in A and B are fixed by migration `20261231099_integrity_fixes.sql` and the app changes made
with it. Test: `supabase/tests/payments/books_agree_test.sh` (62 checks), which repeats every action below
and fails if any gap moves. Not yet on test or live: see `docs/TO_FINISH.md`. C1 was a mistake in this
audit (corrected below). C2 is fixed. While fixing, two more cases of the same kind as A4 were found
and fixed: a supplier bill's price difference was posted to Stock, and a return to a supplier at a price
other than the cost left a gap. One more bug of the same kind was found and fixed: saving a customer's
details sent the balances on screen too, so a sale made after the form opened could be undone.

## How it was checked

1. **Stored data**, live (`eotlehntswllsvzhtioy`, migrations to 20261231087) and test
   (`alydvbkyxylthxmwsibe`, to 20261231097). Checks: every books entry balances, every sale has a
   books entry, sale totals equal their lines, no negative stock, no posting errors, each money
   account in the books equals the Payments balance (`money_assets`), and the books' Stock equals
   count x cost.
2. **Access rules**: `supabase/tests/permissions/grants_check.sql` on live and test, plus catalog
   checks: row security, policies, grants to `anon`, definer functions, views.
3. **Every money and stock action, done for real** on a test copy. Each action was run through the
   same server function or table write the app uses, then the gap between the books and the screens
   was measured (money, stock value, what customers owe, wallets). A gap that changes = broken.
4. **All 104 database test suites** (`bash scripts/run-db-tests.sh`).

## Result in one line

The stored data agrees everywhere. The access rules are sound. **There are 5 breaks that staff can
reach from the app's own screens, and 8 more through direct database writes that the access rules
allow.** One test suite failed, but because of the test, not the app (C1).

## Stored data: no breaks

| Check | Test | Live |
|---|---|---|
| Unbalanced books entries | 0 | 0 |
| Sales with no books entry | 0 | no sales |
| Sales whose total differs from its lines | 0 | no sales |
| Products below 0 stock | 0 | no products |
| Books posting errors | 0 | 0 |
| M-Pesa: books vs Payments screen | 1,062.50 = 1,062.50 | no money rows |
| Stock: books vs count x cost | 11,366.00 = 11,366.00 and 2,750.00 = 2,750.00 | no stock |

Live was wiped on 2026-12-29 and has 1 business, 0 products and 0 sales, so there is no live data
to compare yet.

## A. Breaks reachable from the app's screens

### A1. Wallet top-up ignores the payment method and never moves the money balance (high)

- **Where:** `src/features/customers/sheets/PaySheet.tsx` shows the method picker only for "Pay"
  (not "Top up"). `customerStore.depositCustomerWallet` and `process_wallet_topup` take no method.
  `process_wallet_topup` never calls `fn_post_money_asset`. The books rule for `cledger`
  (`acc_post_source`) falls back to **Cash** when the note has no "via ...".
  The AI assistant's top-up (`pendingActionStore.ts:387`) has the same problem.
- **Seen:** a 200.00 top-up put Cash +200.00 in the books, and no Payments balance changed (gap
  200.00). Repeated with 80.00: same result. When part of the top-up pays off debt, that part is
  also booked as Cash with no money balance change.
- **Breaks:** money rules 1 and 2. M-Pesa top-ups show up as Cash in the books, and the Payments
  screen never shows the money at all.
- **Fix:** add `p_method` to `process_wallet_topup`, write the method in the ledger note (or a
  column), call `fn_post_money_asset` for the whole amount, and show the method picker for "Top up".

### A2. "Use wallet" is booked as the wallet paying off debt, even when there is no debt (high)

- **Where:** `process_wallet_spend` writes a `wallet_usage` row with no sale.
  `acc_post_source('cledger')` posts every such row as "Wallet money paid debt":
  Dr Customer wallet money, Cr **Customers owe us**.
- **Seen:** a customer with no debt used 30.00 from their wallet. The books' "Customers owe us" fell
  30.00 below what the customer screens show.
- **Breaks:** rule 2 (receivables). If the money is handed back to the customer, the cash leaving
  isn't recorded either (rule 1).
- **Fix:** decide what "Use wallet" means (cash back, or spent on something). Then post it as
  Dr Wallets / Cr the money account and move `money_assets` (cash back), or require a sale.

### A3. Changing a product's cost revalues the shelf with no books entry (high)

- **Where:** Inventory edit form (`InventoryView.tsx:354`, saves `cost`) and the AI's
  `update_product` (`pendingActionStore.ts:420`). There is no trigger on `products.cost`.
- **Seen:** cost 30.00 to 40.00 on 10,104 loaves: the stock on the shelf went up 101,040.00 and the
  books did not move.
- **Breaks:** rule 2. Accounting's Check screen (`acc_checks`) shows the difference as a stock gap.
- **Fix:** on a cost change with stock on hand, post a revaluation entry (Dr/Cr Stock vs
  "Stock losses & count differences"). Or value the books check at the posted cost instead of
  today's cost.

### A4. Restock from supplier at a different price drifts the stock value (high)

- **Where:** `restock_from_supplier` (Inventory, Restock from supplier).
- **Seen:** with "update cost" **on**, 10 loaves at 45.00 (cost was 30.00) revalued all 10,000 on the
  shelf (gap 150,000.00), while the books added only the 450.00 paid. With "update cost" **off**,
  10 milk at 45.00 (cost 60.00) gave a gap of 150.00. No entry records the price difference.
- **Breaks:** rule 2, for any purchase price that differs from the product's cost.
- **Fix:** the same posting as A3, run inside `restock_from_supplier` (and `receive_purchase`):
  either a weighted-average cost with revaluation, or a price-difference entry.

### A5. "Debt added" on the Pay sheet is two separate writes worked out on the phone (medium-high)

- **Where:** `customerStore.adjustCustomerDebt` (`src/stores/customerStore.ts:240`). It reads the
  balance, works out the new one on the device, updates `customers`, then inserts the
  `customer_ledger` row in a second call. When the customer has a wallet, it also inserts a
  wallet-usage row first.
- **Seen:** between the two writes, the debt is on the customer with no books entry (gap 100.00).
  If the second call fails (offline, timeout), the gap stays for good. If two staff save at once,
  one change is lost, because the device sends an absolute balance.
- **Breaks:** rules 1 and 4.
- **Fix:** one server function (like `process_debt_payment`) that locks the customer row, changes
  the balance and writes the ledger in one transaction.

## B. Breaks through direct database writes the access rules allow

These aren't on any screen, but every signed-in staff member has the app's API key. Anyone holding
the permission shown can do them from a browser console. The fix in each case is a guard trigger,
or removing the grant and routing the change through a function.

| # | Write | Needs permission (default roles) | Seen | Gap |
|---|---|---|---|---|
| B1 | `update products set stock = ...` | `products.update` / `inventory.adjust_stock` | stock changes with no adjustment row and no books entry | 3,000.00 for +100 |
| B2 | `update customers set wallet_balance/debt_balance` (and insert a customer with a balance) | `customers.manage` (Owner, Manager) | no ledger row, no books entry; the "wallet pays debt" trigger then posts on top of the unbacked wallet | 500.00 wallet; 700.00 opening debt |
| B3 | `insert into transaction_items` on a **saved** sale | `pos.create_sale` (Cashier) | guard `trg_0_saved_sale_items_fixed` is UPDATE/DELETE only; sale stays 200.00 while its lines become 300.00, stock leaves the shelf, no sales income | goods given away unrecorded |
| B4 | `delete from expenses` (hard delete) | `expenses.delete` | money balance reversed, books entry kept (`trg_acc_expense` is INSERT/UPDATE only) | 120.00 |
| B5 | `insert into payments` | `payments.cash` / `payments.mpesa` / `payments.verify` | books Cash +75.00, money balance unchanged | 75.00 |
| B6 | `insert into inventory_adjustments` | `inventory.adjust_stock` / `inventory.wastage` | books Stock moves, shelf count doesn't | 280.00 |
| B7 | `delete from products` for a product never sold | `products.delete` | `fn_trap_product_hard_deletes` only stops sold products; the soft-delete "stock left" check is skipped; the books keep the stock | 350,000.00 |
| B8 | `customer_ledger` row of type `debt_adjustment` (reduce debt) | `customers.debts` / `pos.create_sale` | booked as "Debt added by hand" (Dr Customers owe): reducing a debt by 40.00 *raises* the books' figure by 40.00. The app never sends 'subtract' today | 80.00 |

The app itself uses soft delete for expenses and products, never sends stock from the product
form, and blocks sale edits. These gaps are in the database rules, not in the screens.

## C. Other problems found

- **C1. (Corrected: not an app bug.)** `records/restore_company_links_test.sh` failed 7 of 8 checks
  because it always ran on the container's own `postgres` database instead of the database the
  runner built from the migrations. On the right database all 8 pass. The test now uses `$DB`.
- **C2. The AI's "update product" changes the unit without converting** (`pendingActionStore.ts:424`
  writes `unit` directly). The form uses `change_product_unit`, which converts stock and cost
  (checked: kg to g converts correctly). Through the AI, 10,000 pieces become 10,000 kg. The value
  still agrees, but the count now means something else.
- **C3. The test project's admin database address is empty** in
  `~/denso-secrets/test/backup-tool.env`, and the note there says the `.env.test` password is wrong.
  The test data was read through the Supabase API instead.

## What was checked and holds

- **Access:** `grants_check.sql` finds 0 problems on live and test. Every public table has row
  security on. No table write is granted to `anon`. No write policy is `true`. Every view runs as
  the caller. The 28 definer functions callable without sign-in are storefront, order status
  (needs number + phone), visit/crash logging, and backup reports locked by a hashed key. The
  signed-in money functions check `assert_permission`. The invite function needs the secret code
  and a matching email. Edge functions: the M-Pesa till, Airtel and USSD callbacks check a secret
  token per business; `export-company` needs the service key.
- **Money and stock through the app's functions, all agree (gap 0.00):** cash sale, M-Pesa sale,
  credit sale, debt payment (M-Pesa), petty cash, restock at the same cost, damage, full refund by
  credit note with stock back, expense add / edit amount / edit method / soft delete, pack sale
  (1 tray of 6 takes 6 x cost = 240.00), unit change through `change_product_unit`.
- **Guards that work:** a sale whose lines don't add up to its total is refused; saved sales and
  saved lines can't be edited or deleted; a cost the app sends on a sale line is ignored; the
  made-to-order and pack size of a line are set by the server; a product with stock left can't be
  removed; "Adjust stock > Restock" is refused, so bought stock must go through Restock from
  supplier (P1 of the 2026-12-05 stock audit is fixed); a credit sale can't be removed.
- **Database tests (before the fixes):** 103 of 104 suites pass (`bash scripts/run-db-tests.sh`, 1,348 s, migrations to
  20261231098). Only `records/restore_company_links_test.sh` fails (C1). The suites pass because
  none of them tries the cases in A and B.

## Suggested order of fixes

1. A1 wallet top-up method + money balance (affects every top-up).
2. A3 + A4 one stock revaluation posting, used by product cost edits and restocks.
3. A2 decide what "Use wallet" means and post it to match.
4. A5 one server function for debt added and reduced (also fixes B8).
5. B1-B7 guard triggers: block `products.stock` changes outside the stock functions, block balance
   edits on `customers` outside the ledger functions, block new lines on a sale that already has
   lines, post or block hard deletes of expenses and never-sold products with stock, and route
   `payments` and `inventory_adjustments` inserts through their functions.
6. C1: no app change needed; the test now runs on the database the runner built.
