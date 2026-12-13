# Add-ons that block normal business (2026-12-13)

**Question:** which add-ons, when not bought or no longer paid, stop something the plan itself should
guarantee?

**Answer:** most add-ons only hide their own feature. The trouble is **work already started**: when an
add-on lapses, the records it created stay, and the buttons to finish them disappear. Every company
meets this once, because the free trial has almost every add-on and Starter has none
(`20261121001_shop_features.sql`, `plans`).

"Tested" means reproduced on a throwaway test database on 2026-12-13. "Code" means read from the
permission each database function asks for, not run. Nothing was checked on live.

## Findings, worst first

| # | Add-on | What goes wrong without it | Evidence |
|---|---|---|---|
| 1 | Buying | Nobody, Owner included, could restock. **Fixed** (`20261231045`), not on test or live yet | Tested |
| 2 | Promotions | Sales **keep earning points** (on by default), nobody can switch points off, and the till offers "use points" and then refuses with "Your role does not allow this". The online shop still lets customers spend them | Tested (earning, till refusal); code (online) |
| 3 | Online store | The shop closes, but **orders already paid** can't be moved to preparing, delivered or cancelled (`staff_update_online_order` asks for `online_store.view`). A customer has paid and staff can't close the order | Code |
| 4 | Buying | **A supplier bill still owed** can't be paid or voided: the Buying screen is gone. Only a company with Accounting can pay it from Finance. Paying it as an ordinary expense would count the cost twice | Code |
| 5 | Branch transfers | **Stock on the way** can't be received or cancelled. It has left one branch and never reaches the other | Code |
| 6 | Production | A **batch in progress** can't be completed or cancelled; its ingredients are already taken out of stock | Code |
| 7 | Regular orders | Reminders **keep ringing** (`ring_regular_orders` only asks for selling rights) but the order can't be paused, changed or removed | Code |
| 8 | All | Removing an add-on or moving to a smaller plan warns about **branches and staff only**, never about the open records above (`platform_change_plan`) | Code |

## Fine as they are

- **Accounting:** the books are still written; only the screens are hidden.
- **Deliveries:** delivery is left off the till. The website's delivery switch stays with the website.
- **Quotes and orders:** open quotes are hidden; they hold no stock or money.
- **Stock report, AI, bulk messaging:** only their own feature goes.

Not examined: what happens to a business's own web address or email address when that add-on lapses.

## Recommendations

**The rule to adopt:** an add-on controls **starting** new work. **Finishing, paying, cancelling and
switching off** what already exists is part of every plan.

In this order:

1. **Points (finding 2).** Without Promotions: stop new points being earned, keep existing balances,
   and let customers spend them down at the till. It affects every Starter sale today.
2. **Paid online orders (3) and supplier bills (4).** Real money from customers and to suppliers.
   Allow fulfilling or cancelling an existing order, and paying or voiding an existing bill.
3. **Transfers, batches, regular orders (5-7).** Allow receive/cancel, complete/cancel, and
   pause/remove. Each needs a small list of open items somewhere every plan can see.
4. **Warn before removing (8).** Show "You still have 2 unpaid supplier bills and 1 transfer on the
   way" before an add-on is stopped or a plan is lowered.
5. **Test it.** One test per add-on: create the open record, move to Starter, finish it.

Smaller point: paying during a restock needs `purchases.approve` or Accounting. A custom role with
only `purchases.create` can't restock on a plan without Buying.

## Built (2026-12-13, owner chose "all of it" and "stop earning, allow spending")

Not on test or live yet. Migration `20261231055_addons_keep_finishing.sql`:

- Each finishing function sets `app.open_module` for its own request. `has_permission` then checks
  that module's permissions by role only. Starting functions don't set it, so they stay closed.
- No points are earned without Promotions (the existing points-off trigger now also checks the
  module). Spending, refunding and redeeming points already held work on every plan.
- `addon_open_work` lists what is still open, only what the caller's role may finish. It backs the
  **Still open** card on Home (`src/components/plan/UnfinishedWork.tsx`) and the list shown before
  **Stop** on Business > Add-ons.
- The Console's plan and add-on changes return the same list as warnings (`fn_addon_open_warnings`).

Tests: `supabase/tests/saas/addons_finishing_test.sh` makes each kind of open record, moves the
company to Starter, checks new work is refused, then finishes every record and checks the books balance.

Known limit: `app.open_module` lasts until the end of the database transaction. A finishing call
opens its module for the rest of that one request only. No function finishes records of two
different modules in one call.
