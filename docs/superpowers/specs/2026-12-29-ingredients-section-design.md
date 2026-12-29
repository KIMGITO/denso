# Ingredients section (design)

29 December 2026. Choices made by the owner in conversation; awaiting approval of this document.
Builds on `2026-12-29-ingredients-made-to-order-design.md` (migration 20261231078, on test) and
changes one rule of it: recipes now take only from ingredients, never from a product for sale.

## Why

A kitchen buys rice, beans and cooking oil to cook with. These are not things the shop sells, so
they should not clutter the Products list or need a full product form. Kitchen or store staff
should be able to manage them without seeing the shop's selling prices. They still need stock,
low-stock alerts, reordering and supplier buying, and recipes must cost them at what they really
cost. When a product for sale (milk) is also cooked with, the kitchen uses only the milk that has
been moved to ingredients; the till sells the rest (owner, 2026-12-29). The books must always
balance.

## Goals

- An **Ingredients** screen (Stock group) with its own list, search, filter and a short form.
- Ingredients show only in Ingredients: never on the Products list, the till, the website or a sale.
- A product for sale can have **one linked ingredient** (milk for cooking). Stock moves between
  them on purpose: "Move to ingredients" and "Move back".
- **Recipes (and made-to-order dishes) take only ingredients.**
- Its own permissions: `ingredients.view`, `ingredients.create`, `ingredients.edit`,
  `ingredients.delete`, enforced in the database (owner's choice).
- Low-stock alerts, reorder suggestions, supplier orders, restock, count, wastage, transfers and
  the books work for ingredients exactly as for products.

## Non-goals

- No new costing logic. Recipe and made-to-order costing keep using each ingredient's `cost`.
- No kitchen count or food-cost report (still on the later list).
- No category, VAT, picture, selling price, barcode, website, supplier price, lead time or
  perishable fields for ingredients (owner: keep only what's needed).

## Anti-goals (a failure even if it works)

- A stock move between milk and its ingredient that changes the books' stock value, or that isn't
  recorded on both sides.
- A recipe or a made-to-order sale taking stock from a product for sale.
- Staff with only Ingredients access seeing selling prices.

## Approaches considered

1. **Ingredients are rows in `products` with "Sold to customers" off, and a linked ingredient for
   a product for sale (picked).** Restock, supplier orders, alerts, counts, transfers and books
   posting already work on these rows, so nothing posts in a new way.
2. **A separate ingredients table.** Rejected: restock, supplier orders, alerts, counts, transfers
   and books posting would each need a second path that could drift.
3. **One shared milk stock (the earlier version of this design).** Replaced on the owner's call:
   the kitchen must use only the milk moved to it.

## What gets built

### Database (one migration, next number after 20261231080)

- An **ingredient** is a `products` row with `sold_to_customers = false`. Such rows get
  `category = 'Ingredients'`, `price = 0`, `show_on_website = false` and the default VAT type,
  and those fields are never shown for them.
- `products.ingredient_of uuid NULL REFERENCES products(id)`, unique when set: the product for
  sale this ingredient is linked to.
  - Allowed only on an ingredient row.
  - The linked product must be for sale and not made to order.
  - The ingredient's name and unit follow the product's (trigger).
- **Move to ingredients:** `move_to_ingredients(p_product_id, p_qty)` (security definer, needs
  `ingredients.edit`).
  - Creates the linked ingredient on first use.
  - Takes `p_qty` off the product (refused if there isn't that much; `products_stock_check`)
    and adds it to the ingredient.
  - The ingredient's cost becomes the weighted average of what it held and what came in at the
    product's cost.
  - Writes one `inventory_adjustments` row on each side, with a shared reference (new types
    'Moved to ingredients' / 'Moved from product').
- **Move back:** `move_from_ingredients(p_ingredient_id, p_qty)` does the reverse, at the
  ingredient's cost, with the product's cost averaged the same way.
- **Books:** both rows sit in the same Stock account, so a move leaves the books' stock value
  unchanged. No books entry and no new source type are needed. The test (below) proves it.
- **Recipes:** a trigger on `bom_ingredients` refuses a product for sale ("Move it to
  ingredients first"). `fn_take_recipe` already takes from whatever the recipe names.
  - Backfill: every existing recipe line that names a product for sale gets that product's linked
    ingredient (created, stock 0) instead.
  - Made-to-order sales of those dishes will show "Short" until milk is moved across. That is
    acceptable on test (data wiped 2026-12-29). Check live has no recipes before promoting.
- **Permissions:**
  - add `ingredients.view/create/edit/delete` to the permission list;
  - Owner and Manager roles get all four (backfill for existing businesses);
  - roles with `bom.view` or `inventory.view` today get `ingredients.view`.
- **Policies:**
  - `pol_products_select` also lets `ingredients.view` read ingredient rows (they carry no
    selling price);
  - insert, update and delete of ingredient rows allow `ingredients.create/edit/delete`;
  - updates to rows for sale stay as they are;
  - grants go to `authenticated`;
  - `permissions_test.sh` gets the new codes.
- **Delete:** needs `ingredients.delete`. Same soft-delete and delete-impact checks as products.
  It is refused while the ingredient is in a recipe or still has stock (move it back or count it
  to 0 first).

### App

- **Ingredients screen** (`screens.ts`, group Stock, `permissions: ['ingredients.view']`,
  module `production`):
  - list: name, stock with unit, low-stock state, cost, supplier, and "From Milk" when linked;
  - search by name or supplier, and a Low stock filter;
  - swipe and long-press actions like the other lists: Restock, Count, Wastage, Move back
    (linked only), Edit, Delete, each shown only with its own permission;
  - **Add ingredient**: name, unit, cost, opening stock, low-stock level, reorder amount, main
    supplier. Shared components only (`Input`, `NumberInput` with `QTY_DECIMALS`,
    `SearchableDropdown`). Opening stock posts as a new product's opening stock does today;
  - **Move from a product**: pick a product for sale (`SearchableDropdown`) and an amount. This
    needs `ingredients.edit` and `products.view`.
- **Products (Inventory) screen:**
  - ingredients are no longer listed;
  - a product for sale with a linked ingredient shows "Kitchen: 20.0 L" and a "Move to
    ingredients" action;
  - the "Sold to customers" switch is removed from the product form. Not-sold items are made in
    Ingredients;
  - existing not-sold products simply appear in Ingredients.
- **Recipes:** the screen "Recipes & ingredients" is renamed "Recipes". Its ingredient picker lists
  ingredients only.
- **Global search:** ingredients open in Ingredients. Staff with only `ingredients.view` see no
  prices.
- **Low stock, reorder, supplier orders, stock count, stock history, transfers:** these keep
  listing ingredients, with an "Ingredient" tag.

### Books and money check (test DB)

Add an ingredient with opening stock, restock it, waste some, count it, move milk across and back,
and use both in a made-to-order sale. For each step, debits = credits, and the books' stock value
equals the sum of stock times cost.

### Documents

Update the user guide (Stock: Ingredients, Recipes) and the system document. Regenerate the
permission and screen tables with `generate_reference.py`, update
`2026-12-29-ingredients-made-to-order-design.md` (recipes take ingredients only), then rebuild the
PDFs.

## Left to the builder

Screen wording, the column order of the list, the icon, and the exact names of the new adjustment
types.
