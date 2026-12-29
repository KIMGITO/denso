# Recipes, restaurants, combos and packaging: what the app does today

29 December 2026. Checked against the code, not run on a database. Files are named so each point can be checked.

## Short answer

Table numbers and kitchen tickets matter less than three things that stop a restaurant today:

1. **A restaurant cannot sell a dish it has not "produced" first.** A sale for more than the stock is refused
   (`fn_process_transaction_item`, `20261229001`). A dish with 0 in stock cannot be sold at all. Kitchens
   don't count plates, so they hit this at the first order.
2. **Recipes take the wrong amounts.** The size of the batch is stored but never used (bug R1 below).
3. **Recipes don't reach the books.** Cooking moves stock on the shelf but nothing in the books, so profit
   comes out too high (bug R2).

Combos and packaging (milk in a can) need one new idea: **a product made at the moment of sale from other
products** (a "kit"). One feature covers both.

## Bugs found in recipes (Recipes & ingredients screen)

The code is `fn_create_production_batch`, `fn_complete_production_batch` and `fn_cancel_production_batch`
(`supabase/migrations/20261120001_schema.sql`), and `src/features/ProductionBOMView.tsx`.

| # | What is wrong | What happens | Severity |
| --- | --- | --- | --- |
| R1 | The recipe's "Yield Quantity" is saved and shown but never used. Ingredients are multiplied by the number of items made. | Recipe "1 pot: 2 kg rice, makes 20 plates". Make 20 plates: the app takes 40 kg rice (20 x 2 kg), or refuses with "Insufficient stock". The database rule (`20261130007`) says amounts are per batch, so the code and the rule disagree. | High |
| R2 | Making a batch is not posted to the books. Only Damage, Production Waste and count differences are (`acc_post_source`, `stock_adj`). | Ingredients leave the shelf, but their value stays in the books' Stock account. When a plate is sold, the books take the plate's own cost, which is typed in by hand and is often 0. Stock in the books ends higher than the shelf, and profit is too high. This breaks money rule 2. | High |
| R3 | The cost of what was made is never worked out from the ingredients. | `products.cost` of the dish or loaf stays whatever was typed in, so profit per plate is a guess. | Medium |
| R4 | The ingredient's unit is stored as free text and ignored. | A recipe line "500 g flour" for flour stocked in kg takes 500 kg. | Medium |
| R5 | The extra taken for waste (waste %) is recorded as normal use, not as waste. | Waste never shows as a loss; it hides in the stock figures. Cancelling a batch does record waste correctly. | Low |
| R6 | Amounts are rounded to 1 decimal (`20261130007`). | 0.25 L, 0.05 kg salt and 0.75 kg can't be stored. Postgres rounds them: 0.25 becomes 0.3, 0.04 becomes 0. | Medium for milk and kitchens |
| R7 | Two unused tables, `recipes` and `recipe_ingredients`, sit beside the ones in use. | Nothing breaks; it confuses anyone reading the data. | Low |

Correct as it is: cancelling a batch returns at most what was taken, and records the rest as waste in the
books. Every movement has its own line in stock history, with a BATCH- reference.

## How restaurants really work, and what the app should do

A kitchen buys a 25 kg bag of rice, cooks a pot, and sells plates until the pot is empty. Nobody knows how
many plates a pot makes until it's gone. What the owner wants to know is: **what did I sell, what did I
use, and does it add up?**

What fits that:

1. **Dishes are sold without counting them.** Add a switch on a product, **Made to order: don't count
   stock**. The till never refuses that product. Today the switch doesn't exist (`products` has no such
   column).
2. **Ingredients are stock.** Rice, oil, flour and meat are bought into stock as now, with supplier and
   payment (`restock_from_supplier`). They show in the books' Stock account.
3. **Optionally, a rough recipe per plate** ("about 0.2 kg rice"). Each sale takes that off the ingredient
   at the moment of sale, so low-stock alerts work during the day.
4. **A kitchen count** at closing or once a week. Count what is left of each ingredient.
   - **Used** = what you had + what you bought - what is left.
   - The difference from the recipe estimate is shown, not hidden: "Rice: recipes say 9 kg, the count says
     11 kg used".
5. **Books.** Ingredients used are **cost of food sold**, not "stock loss". So for ingredients, a count
   difference posts to cost of sales. For shop goods it keeps posting to losses. This needs one setting
   per product (Ingredient) and a new books source for the kitchen count (money rule 3).
6. **A report: food cost.** Food used ÷ dish sales, by day and week. Most restaurants aim for about a third.
   This is the number a restaurant owner actually wants.

Batch cooking (making 100 mandazi and selling them as stock) still works for bakeries and snack makers,
once R1 to R4 are fixed.

## Combos

"Lunch combo: pilau and a soda, KSh 450".

- **Today:** not possible as one item. Selling them as two lines gives the wrong price, unless the cashier
  adds a discount by hand.
- **Proposal:** a **kit product**, sold as one line at its own price. At the sale it takes each part off
  stock: 1 plate of pilau (made to order, so nothing is counted) and 1 soda. Its cost is the sum of its parts'
  costs, so the books take the right cost of sales. The receipt shows "Lunch combo", optionally with its
  parts underneath in small print. Promotions already exist separately (`promotions` module). A combo is a
  product, not a promotion.

## Packaging: "5 L of milk in a can for KSh 100"

There are three real cases, and the app should handle all three without the can looking like the thing
being sold:

| Case | What the customer sees | Stock | Books |
| --- | --- | --- | --- |
| The can comes with the milk and the customer keeps it | One line: "Fresh milk 5 L (in can)" at one price | Kit: 5 L bulk milk + 1 can | Cost = milk + can, so profit is right |
| The customer brings their own can | One line: "Fresh milk", 5 L | 5 L bulk milk | As any sale |
| The can is returnable for a deposit | "Fresh milk 5 L" and "Can deposit (refundable) KSh 100" | 5 L milk; the can is counted as "out with customers" | The deposit is money we owe the customer, not income. When the can comes back, the deposit is paid back. This needs a new books source (money rule 3). |

The first case is the kit product again: the same feature as combos. One build covers both.

Selling 250 ml and 500 ml from a bulk tank also needs R6 solved. Either count bulk liquids in ml and g,
or allow 3 decimals in recipe and kit amounts only. That second option would be an exception to the owner's
1-decimal rule.

## Status

R1 to R5 are fixed in migration `20261231074` (not live yet). Small amounts follow the owner's choice
of 2026-12-29: count bulk in g and ml, keep one decimal. The app refuses an amount that would round
away and says so. Units are picked from a list or typed, and kg/g and L/ml convert by themselves; changing a
product's unit converts its stock and prices. Tested in `supabase/tests/production/recipe_units_test.sh`.
Step 2 is half done in migration `20261231078` (not live yet): **Sold to customers** off keeps a product as an ingredient only, and **Made to order** sells a dish without counting it, taking its recipe at each sale. Kits (combos, milk in a can) and steps 3 to 5 are not started.

## Suggested order of work

1. **Fix R1 to R5** (yield, books, cost from ingredients, units, waste). This is a correctness fix for
   anyone who already uses recipes. It needs a migration, books entries checked on a test DB (debits =
   credits), and tests.
2. **Made to order + kit products** (covers combos and milk in a can). Sales take kit parts off stock and
   post their cost.
3. **Kitchen count and the food cost report** (ingredients flag, books source, report).
4. **Returnable containers with deposits** (new books source), only if shops ask for it.
5. **Table numbers and kitchen tickets** (held orders already cover small places).

## Not checked

- Nothing here was run on a database. The bugs come from reading the functions; each fix should start with
  a failing test that shows the bug.
- Whether any live business already has recipes or batches. If one does, fixing R2 needs a one-time repair of
  their books (like the La Dicha restock repair, `20261229001`).
