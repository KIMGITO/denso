# Ingredients section Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give ingredients their own screen, short form and permissions. Let a product for sale have
one linked kitchen ingredient that stock is moved into and back from, and make recipes take
ingredients only.

**Architecture:** An ingredient is a `products` row with `sold_to_customers = false`, so restock,
buying, alerts, counts, transfers and books posting stay as they are. A new column
`products.ingredient_of` links the kitchen copy of a product for sale. Two RPCs move stock between
them. The cents left over from rounding the average cost go to the books through the existing
`stock_adj` posting. The app's `InventoryView` gains a `kind` prop and renders as the Ingredients
screen when it is `'ingredients'`.

**Tech Stack:** Postgres (Supabase) and shell DB tests (`supabase/tests/promotions/lib.sh`), React +
Zustand, the app's TS test runner (`src/test/runTests.ts`).

**Spec:** `docs/superpowers/specs/2026-12-29-ingredients-section-design.md`

## Global Constraints

- Money is 2 decimals (`roundMoney`, `formatMoney`). Quantities are 1 decimal
  (`NumberInput decimals={QTY_DECIMALS}`). No `toFixed` on amounts.
- Money rule 2: after every DB test case, books Stock (`system_key = 'inventory'`) equals
  `sum(stock*cost)`, and debits equal credits.
- No new `acc_post_source` type. Move rows reuse `stock_adj`.
- Shared components only (`Input`/`TextInput`, `NumberInput`, `SearchableDropdown`, `Switch`). Never
  a raw `<select>`.
- Every permission the app checks is also checked in the database. New policies get their GRANTs.
- Ingredient fields: name, unit, cost, opening stock, low-stock level (`min_stock`), reorder amount
  (`reorder_qty`), main supplier (`preferred_supplier_id`). Nothing else is shown.
- An ingredient row always has `category = 'Ingredients'`, `price = 0` and `show_on_website = false`.
- Don't add a Claude credit line to commits.

## Review Focus

- **Move more than is there:** refused with "Only 8.0 L of Milk is in stock", and nothing changes.
  The test is in Task 1.
- **Moving into kitchen milk that already holds stock at another cost:** the rounding cents are
  posted, so books equal shelf to the cent (40 L at 100.00 plus 3 L at 101.00). Task 1.
- **Renaming the product, or changing its unit:** the linked ingredient follows. Changing the
  unit is refused while the ingredient has stock, and so is the product's own unit change. Task 1.
- **Deleting a product that has a linked ingredient with stock:** refused with "Move its kitchen
  stock back first". Task 1.
- **A staff member with only `ingredients.view`:** reads ingredient rows, gets no rows for sale,
  and is refused on insert. Task 1.

---

### Task 1: Database

**Files:**
- Create `supabase/migrations/20261231081_ingredient_move_types.sql` with only
  `ALTER TYPE public.inventory_adjustment_type ADD VALUE IF NOT EXISTS 'Moved to Ingredients'` and
  `'Moved from Product'`. It is its own file because a new enum value can't be used in the
  transaction that adds it.
- Create `supabase/migrations/20261231082_ingredients_section.sql`.
- Test: `supabase/tests/production/ingredients_section_test.sh`, in the style of
  `made_to_order_test.sh` (same helpers `books`, `shelf`, `balanced`, `same`).

**Interfaces (produces):**
- `products.ingredient_of uuid NULL REFERENCES products(id)`, with a unique index where it is not
  null.
- `inventory_adjustments.value_rounding numeric(14,2) NOT NULL DEFAULT 0`.
- `move_to_ingredients(p_product_id uuid, p_qty numeric) RETURNS jsonb`, returning
  `{ingredientId, productStock, ingredientStock, ingredientCost}`.
- `move_from_ingredients(p_ingredient_id uuid, p_qty numeric) RETURNS jsonb`, returning
  `{productId, productStock, ingredientStock, productCost}`.
- Permission codes `ingredients.view`, `ingredients.create`, `ingredients.edit`,
  `ingredients.delete`.

- [ ] **Step 1: Write the failing test.** Fixtures as in `made_to_order_test.sh` (B1 business, owner,
  cashier). Each case below is one assertion, followed by `same "<case>"`:
  1. `MILK` is for sale, bought 50 at 100. `move_to_ingredients(MILK, 10)`. Milk stock is 40.0 and
     the kitchen ingredient (`ingredient_of = MILK`) has stock 10.0 and cost 100.00. Its name is
     "Milk", `sold_to_customers` is f and its category is 'Ingredients'. There are two adjustment
     rows with the same `reference_number`.
  2. `move_to_ingredients(MILK, 41)` fails with "Only 40.0 L of Milk is in stock".
  3. Restock milk 3 at 101, then `move_to_ingredients(MILK, 3)`. The ingredient cost is the 2-dp
     average, the books equal the shelf, and the adjustment row's `value_rounding` equals the cents
     posted.
  4. `move_from_ingredients(ING, 5)`. Milk gains 5 and the ingredient loses 5.
  5. Pilau is made to order, with a recipe line on `ING` of 1 L per plate. Selling 2 plates takes
     2 L from `ING` and nothing from `MILK`.
  6. Inserting a `bom_ingredients` line that names `MILK` fails with "Move it to ingredients
     first".
  7. Rename milk to "Fresh milk": the ingredient's name follows. Changing the milk's unit to 'ml'
     while the ingredient has stock fails.
  8. Soft-deleting milk while the ingredient has stock fails with "Move its kitchen stock back
     first".
  9. `as kitchen` (a role with only `ingredients.view`) reads `ING` but not `MILK`, and an insert
     is refused. With `ingredients.create`, an insert of a not-sold row works and comes back with
     category 'Ingredients', price 0 and `show_on_website` f.
  10. Backfill: a recipe line that named a product for sale before the migration now names that
      product's new linked ingredient (stock 0).
- [ ] **Step 2: Run it and see it fail.**
  `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh && C=supabase_db_isms-seedtest bash supabase/tests/production/ingredients_section_test.sh`.
  Expected: it fails on case 1 (the function does not exist).
- [ ] **Step 3: Write `20261231082_ingredients_section.sql`:**
  - **Column checks.** The columns above. A check that `ingredient_of IS NULL OR NOT sold_to_customers`.
  - **Switch guard.** Extend `fn_product_switches_guard`: when `NOT sold_to_customers`, set
    `category := 'Ingredients'` and `price := 0`.
  - **Linked ingredient trigger** on `products`, AFTER UPDATE OF name, unit, deleted_at:
    - copy the name and unit to the row whose `ingredient_of = NEW.id`;
    - refuse a unit change while that row's stock is above 0;
    - refuse a soft delete while it is above 0.
    - BEFORE INSERT/UPDATE on the ingredient row: refuse a link to a product that is not for sale
      or is made to order.
  - **Moves.** Both functions are `SECURITY DEFINER`.
    - They call `assert_permission(business, 'ingredients.edit')` and
      `assert_business_member`.
    - They lock both rows (`FOR UPDATE`, lower id first) and refuse `p_qty <= 0` or more than
      stock. `p_qty` is rounded to 1 dp.
    - `move_to_ingredients` creates the linked row on first use, with the same unit and cost 0.
    - Cost: `round((s*c + q*pc)/(s+q), 2)`. Rounding: `round((s+q)*newcost - (s*c + q*pc), 2)`,
      stored on the receiving side's row as `value_rounding`.
    - Rows: 'Moved to Ingredients' on the giver and 'Moved from Product' on the receiver. They
      share `reference_number` `'MOV-' || <short id>`, and `staff_name` is
      `fn_my_display_name`.
    - `move_from_ingredients` uses the same types swapped. The giver is the ingredient, so the
      rows read 'Moved to Ingredients' on the ingredient and 'Moved from Product' on the product.
      If that wording reads wrong on the stock-history screen, the builder picks better labels
      for the reverse direction in Task 3. The DB types stay these two.
  - **Books.** Patch `acc_post_source` in place with a `pg_temp` helper, as 20261231078 does
    (`mto_patch`, renamed `ing_patch`). In the `stock_adj` branch, when the type is one of the two
    move types and `value_rounding <> 0`, post `inventory` +r and `stock_loss` -r. Add the same
    condition to the `trg_acc_stock_adj` WHEN clause and to the rebuild source list (the
    `p_type = 'stock_adj'` query in `acc_source_ids`, the function that holds the second hit in
    20261231038 at line 1365).
  - **Recipes.** A BEFORE INSERT/UPDATE trigger on `bom_ingredients` refuses a product with
    `sold_to_customers`. The backfill creates linked ingredients and repoints the lines; it runs
    before the trigger is created.
  - **Permissions.**
    - Insert `ingredients.*` into the permission table, in the same place 20261231061 adds
      `kra.view`.
    - `role_permissions` backfill: `ingredients.view` for roles granted `bom.view` or
      `inventory.view`, and all four for roles granted `products.create`.
    - Update `role_default_permissions` for Manager with the four codes added.
  - **Policies.**
    - `pol_products_select`: also `has_permission(business_id, 'ingredients.view') AND NOT sold_to_customers`.
    - insert: also `ingredients.create AND NOT sold_to_customers`.
    - update: also `ingredients.edit AND NOT sold_to_customers` in USING and WITH CHECK.
    - delete stays a soft delete through update, so `ingredients.delete` is checked in the
      app's delete path and in `fn_product_switches_guard` when `deleted_at` is set on a
      not-sold row by someone without `products.delete`.
    - GRANT EXECUTE on both RPCs to `authenticated`.
- [ ] **Step 4: Run it until it passes.** Run the Step 2 command, then
  `made_to_order_test.sh`, `recipe_units_test.sh`, `supabase/tests/buying/restock_from_supplier_test.sh`
  and `bash supabase/tests/permissions/permissions_test.sh`. All pass.
- [ ] **Step 5: Commit** the two migrations and the test: "feat: ingredients section database:
  linked kitchen stock, moves, recipes take ingredients only, ingredients permissions".

### Task 2: App data, permissions, screen entry

**Files:** `src/types.ts`, `src/services/repositories.ts`, `src/services/ingredients.ts` (new),
`src/utils/sellable.ts`, `src/utils/permissions.ts`, `src/utils/screens.ts`,
`src/app/ScreenRouter.tsx`, `src/test/sellableTests.ts`.

**Interfaces:**
- Consumes: the Task 1 RPCs and columns.
- Produces:
  - `Product.ingredientOf?: string` (mapped from `ingredient_of`);
  - `AdjustmentType` gains `'Moved to Ingredients' | 'Moved from Product'`;
  - `isIngredient(p: Pick<Product,'soldToCustomers'>): boolean`, in `sellable.ts`;
  - `kitchenStockOf(productId: string, products: Product[]): Product | undefined`;
  - in `src/services/ingredients.ts`,
    `moveToIngredients(productId: string, qty: number): Promise<{ ingredientId: string }>` and
    `moveFromIngredients(ingredientId: string, qty: number): Promise<void>`, which throw the DB
    message through `toUserMessage`;
  - the screen id `'ingredients'`.

- [ ] **Step 1: Write the failing test** in `sellableTests.ts`:
  - `isIngredient({soldToCustomers:false}) === true`;
  - `isIngredient({}) === false`;
  - `kitchenStockOf('m', [{id:'k', ingredientOf:'m', ...}]).id === 'k'`;
  - `kitchenStockOf('x', [...]) === undefined`.
- [ ] **Step 2: Run it and see it fail:** `npm test`. Expected: FAIL (`isIngredient` not exported).
- [ ] **Step 3: Implement it:**
  - the helpers, the mapping in every `rowToProduct`/`create`/`update` spot that maps
    `sold_to_customers` (repositories.ts lines 129, 197, 246, 269, 294, 316), the two service
    functions and the four codes in `ALL_PERMISSIONS`. Use category `'Ingredients'`,
    descriptions "See ingredients", "Add ingredients", "Edit ingredients and move stock to
    and from products" and "Remove ingredients";
  - the Manager list gains all four;
  - `screens.ts`: `{ id: "ingredients", group: "Stock", title: "Ingredients", description: "Kitchen stock for recipes", keywords: ["ingredients","kitchen","raw","rice","flour","oil"], permissions: ["ingredients.view"], module: "production" }`;
  - rename the `production` entry's title to "Recipes" and drop "ingredients" from its
    keywords;
  - `ScreenRouter`: `activeTab === 'ingredients'` renders
    `<SecurityGuard permission="ingredients.view"><InventoryView kind="ingredients" /></SecurityGuard>`.
- [ ] **Step 4: Run `npm test` and `npx tsc --noEmit`.** Both pass.
- [ ] **Step 5: Commit** "feat: ingredients permissions, screen entry, move service".

### Task 3: Ingredients screen and Products list

**Files:** `src/features/InventoryView.tsx`,
`src/components/ingredients/IngredientFormFields.tsx` (new),
`src/components/ingredients/MoveStockSheet.tsx` (new),
`src/components/products/ProductSaleSwitches.tsx`, and `src/features/ProductionBOMView.tsx`.

**Interfaces:**
- Consumes: from Task 2, `isIngredient`, `kitchenStockOf`, `moveToIngredients`,
  `moveFromIngredients`, `Product.ingredientOf`, and the `ingredients.*` codes.
- Produces:
  - `export default function InventoryView({ kind = 'products' }: { kind?: 'products' | 'ingredients' })`;
  - `MoveStockSheet({ direction: 'in' | 'out', product?: Product, ingredient?: Product, products: Product[], onDone(): void })`.

- [ ] **Step 1: Write the failing test.** Add `src/test/ingredientListTests.ts`, registered in
  `runTests.ts`, for a pure helper `listFor(kind, products)` in `src/utils/sellable.ts`:
  - `'products'` drops ingredients;
  - `'ingredients'` keeps only ingredients.
- [ ] **Step 2: Run it and see it fail:** `npm test`.
- [ ] **Step 3: Implement it:**
  - `listFor` feeds `filteredProducts`.
  - In ingredients mode, the permission flags read `ingredients.create`, `ingredients.edit` and
    `ingredients.delete` instead of `products.create`, `products.update` and `products.delete`.
    Stock actions keep their `inventory.*` codes.
  - The add and edit sheets render `IngredientFormFields`: name, unit (`UnitInput`), cost,
    opening stock on add only, low-stock level, reorder amount and main supplier
    (`SearchableDropdown` over `listSuppliers`). A linked ingredient's name and unit are read-only.
  - The header has the Add ingredient button and "Move from a product", which opens
    `MoveStockSheet direction="in"` with a product picker.
  - Rows of linked ingredients show "From <product name>" and a Move back action.
  - The search placeholder reads "Search ingredients". The list shows no price and no picture.
  - Products mode: a row with `kitchenStockOf` shows "Kitchen: <qty> <unit>", with a swipe
    action "Move to ingredients" when the user has `ingredients.edit`.
  - `ProductSaleSwitches` loses the "Sold to customers" switch and keeps Made to order. The
    product form saves `soldToCustomers: true`.
  - `GlobalSearch.tsx`: a product hit that is an ingredient opens the `ingredients` screen. If
    the search row doesn't carry `sold_to_customers`, add it to the `global_search` result in
    the Task 1 migration.
  - Low stock, reorder, supplier order pickers, stock count and stock history show a small
    "Ingredient" tag on `isIngredient` rows. They stay in those lists.
  - `ProductionBOMView`: the ingredient pickers (around lines 750 and 837) list
    `products.filter(isIngredient)`. The dish picker (around line 685) lists products for sale.
    When a recipe already holds a product for sale, it says "Move it to ingredients first".
- [ ] **Step 4: Check it.** Run `npm test` and `npx tsc --noEmit`, then `npm run dev` (test DB).
  As the owner:
  - add Rice, and see it in Ingredients only;
  - move 10 L of milk, and see Products show "Kitchen: 10.0 L";
  - add milk to a recipe;
  - see a cashier role not see Ingredients.
- [ ] **Step 5: Commit** "feat: Ingredients screen, kitchen stock moves, recipes pick ingredients".

### Task 4: Docs, money check, finish

**Files:**
- `documentation/current/02-user-guide.md` (Stock: Ingredients, Recipes);
- `documentation/current/04-technical-documentation.md`;
- `documentation/public/02-features.md` (no prices or URLs);
- `docs/superpowers/specs/2026-12-29-ingredients-made-to-order-design.md` (recipes take
  ingredients only);
- `docs/TO_FINISH.md`.

- [ ] **Step 1: Run the money check on the test DB.** Your worked example: 50 L at 100.00, then move
  10, so 40 L worth 4,000.00 for sale and 10 L worth 1,000.00 in the kitchen. Make 10 L of mala
  (recipe 1 L milk per L) in a batch, then sell it at 200.00 a litre. Sales are 2,000.00, cost of
  goods is 1,000.00, and books Stock = shelf and are balanced after each step. Add this as a
  final case in `ingredients_section_test.sh`.
- [ ] **Step 2: Update the docs:** edit the Markdown, run
  `python3 documentation/tools/generate_reference.py`, then
  `python3 documentation/tools/build_current_pdf.py` and `python3 documentation/tools/build_public_pdf.py`.
- [ ] **Step 3: Write the To finish steps** at the top of `docs/TO_FINISH.md`:
  - ship to test (`npm run ship`), then check the Telegram message;
  - **You:** try it on the test app (Rice, move milk, mala);
  - before promoting, run `select count(*) from bom_ingredients` on live; if it is above 0,
    check those dishes after the promote.
- [ ] **Step 4: Commit** "docs: ingredients section".
