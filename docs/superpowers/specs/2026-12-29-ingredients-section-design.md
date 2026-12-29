# Ingredients section (design)

29 December 2026. Choices made by the owner in conversation; awaiting approval of this document.
Builds on `2026-12-29-ingredients-made-to-order-design.md` (migration 20261231078, on test).

## Why

A kitchen buys rice, beans and cooking oil to cook with. These are not things the shop sells, so
they should not clutter the Products list or need a full product form. Kitchen or store staff
should be able to manage them without seeing the shop's selling prices. They still need stock,
low-stock alerts, reordering and supplier buying, and recipes must cost them at what they really
cost. A sold product (milk) can also go into a recipe (yoghurt). The books must always balance.

## Goals

- An **Ingredients** screen (Stock group) with its own list, search, filters and a short form.
- Ingredient-only items (Sold to customers off) show **only** in Ingredients, not in Products.
- A sold product used as an ingredient shows in **both**: in Products (full form) and in
  Ingredients with an "Also sold" tag. It's one record with one stock (owner's choice).
- Its own permissions: `ingredients.view`, `ingredients.create`, `ingredients.edit`,
  `ingredients.delete`, enforced in the database (owner's choice).
- Low-stock alerts, reorder suggestions, supplier orders, restock, count, wastage, transfers and
  the books all keep working for ingredients exactly as for products.

## Non-goals

- No new stock, costing or books logic. Recipe and made-to-order costing stay as built (they use
  each ingredient's `products.cost`).
- No kitchen count or food-cost report (still on the later list).

## Anti-goals (a failure even if it works)

- Milk's stock split into two records, or any ingredient movement that misses the books.
- Staff with only Ingredients access seeing selling prices.
- An ingredient appearing on the till, the website or a sale.

## Approaches considered

1. **One record, own screen (picked).** Ingredients stay rows in `products`. New screen, short
   form, permissions, and a server function for reading. Stock, buying and books are unchanged, so
   they stay balanced.
2. **Separate ingredients table.** Rejected: milk would be in two places with two stocks, and
   restock, supplier orders, alerts, counts, transfers and books posting would each need a second
   path that could drift.
3. **A tab inside Products.** Rejected: no separate permissions, and the kitchen would still need
   Products access (prices).

## What gets built

### Database (one migration, next number after 20261231080)

- `products.used_as_ingredient boolean NOT NULL DEFAULT false`. An item **is an ingredient**
  when `NOT sold_to_customers OR used_as_ingredient`.
  - Set to true automatically when a sold product is added to any recipe (`bom_ingredients`
    insert trigger). Existing recipe ingredients are backfilled to true.
  - Can be set by hand ("Add a product you sell", below). Taking it off is refused while the
    product is in a recipe.
- Permissions `ingredients.view/create/edit/delete` added to the permission list. Owner and
  Manager roles get all four (backfill for existing businesses). A role that has `bom.view` or
  `inventory.view` today gets `ingredients.view`, so no one loses sight of what they see now.
- **Reading:** `get_ingredients(p_business_id)` (security definer, needs `ingredients.view`)
  returns ingredient rows with only ingredient fields: id, name, category, unit, cost, stock,
  min_stock, reorder_level, reorder_qty, preferred_supplier_id, supplier_price, lead_time_days,
  perishable, expiry_days, sold_to_customers, made_to_order. It never returns price, website or
  VAT fields. `pol_products_select` also lets `ingredients.view` read rows where
  `NOT sold_to_customers` (those have no selling price), so stock screens that read the table
  keep working for kitchen staff. Sold rows stay hidden from them at the row level.
- **Writing:** `save_ingredient(...)` (security definer).
  - Create needs `ingredients.create` and always makes `sold_to_customers = false`,
    `show_on_website = false`, `price = 0`.
  - Edit needs `ingredients.edit` and changes only the ingredient fields above. On an "Also sold"
    item it never touches price, VAT or website fields.
  - Opening stock goes through the same path and books entry as an opening stock on a new product
    today (no second path).
  - A cost change follows the same rule as a product cost edit today.
- **Delete:** needs `ingredients.delete`. Same soft-delete and delete-impact checks as products,
  and it is refused while the item is in a recipe. On an "Also sold" item, delete in Ingredients
  only clears `used_as_ingredient`.
- Run `supabase/tests/permissions/permissions_test.sh` with the new codes. Grants go to
  `authenticated` on both functions.

### App

- **Ingredients screen** (`screens.ts`, group Stock, `permissions: ['ingredients.view']`,
  module `production`):
  - list: name, stock with unit, low-stock state, cost, supplier, "Also sold" tag;
  - search (name, category, supplier) and filters (Low stock, Also sold, category);
  - swipe and long-press actions like the other lists: Restock, Count, Wastage, Edit, Delete,
    each shown only with its own permission;
  - **Add ingredient**: the short form, with name, unit, category, cost, opening stock, low-stock
    level, reorder level and amount, main supplier and supplier price, and perishable with shelf
    days. Shared components only (`Input`, `NumberInput` with `QTY_DECIMALS`, `SearchableDropdown`,
    `Switch`);
  - **Add a product you sell**: a dropdown of sold products that aren't marked yet. It needs
    `ingredients.edit` and `products.view`.
- **Products (Inventory) screen:** ingredient-only items are no longer listed. A sold product
  that is also an ingredient shows a small "Used in recipes" tag. Making a new product with "Sold
  to customers" off now points to Ingredients.
- **Rename:** the existing "Recipes & ingredients" screen becomes "Recipes". Its ingredient picker
  still offers every product, sold or not (unchanged).
- **Global search:** ingredient-only items open in Ingredients. A staff member with only
  `ingredients.view` gets ingredient results without prices.
- **Low stock, reorder, supplier orders, stock count, stock history, transfers:** these keep
  listing ingredients, with an "Ingredient" tag where it helps tell rice from goods for sale.

### Books and money

No new source type and no new money path. Restock, opening stock, wastage, counts, transfers,
production and made-to-order sales all post exactly as today. Check on the test DB: add an
ingredient with opening stock, restock it, waste some, count it, use it in a made-to-order sale.
For each step, debits = credits and the stock value in the books equals stock times cost.

### Documents

Update the user guide (Stock: Ingredients, Recipes), the permissions reference (regenerate with
`generate_reference.py`) and the system document, then rebuild the PDFs (documentation rule).

## Left to the builder

Screen wording, the column order of the list, the icon, and where the tag sits on the Products list.
