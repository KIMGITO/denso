# Ingredients and made-to-order dishes (design)

29 December 2026. Approved by the owner in conversation ("now fix them").

> **Changed the same day** by `2026-12-29-ingredients-section-design.md` (migrations 20261231081-082):
> recipes now take ingredients only. Milk that is sold and also cooked is moved to its own kitchen
> copy first; the "same stock" rule below no longer holds. The "Sold to customers" switch left the
> product form: ingredients are added on the Ingredients screen.

## Why

A restaurant buys raw rice and sells plates of rice; a milk bar sells fresh milk and also turns
some of it into yoghurt. Raw rice must never look like something the shop sells, milk must be
both sold and used, and a kitchen must be able to sell plates it never counted. Audit:
`docs/audits/RECIPES_RESTAURANTS_AUDIT_2026-12-29.md` (steps 2, part).

## Approaches considered

1. **A separate "ingredient" kind of item.** Rejected: milk would need to be in two places and
   its stock would split.
2. **One switch per product, "Sold to customers" (picked).** Any product, sold or not, can be a
   recipe ingredient (already true on the Recipes screen). Off = hidden from the till and website.
3. **Hide by category.** Rejected: categories are for the shelf and website, not for this.

## What gets built

- `products.sold_to_customers` (default true) and `products.made_to_order` (default false).
- **Not sold:** hidden from the till (POS, Quick Sale, quotes) and the website; the database
  refuses it on a sale (`fn_process_transaction_item`) and on a quote/order delivery, and turns
  `show_on_website` off. Still in stock, restocking, alerts, recipes and the books.
- **Made to order:** the till never refuses it for stock. Each sale takes the recipe's amounts
  (per batch, scaled by quantity, units converted, waste included) off the ingredients as
  `Production Consumption` rows with the receipt number. The sale line's `unit_cost` is what those
  ingredients cost, so the books' existing sale entry (Cost of goods sold / Stock) matches the
  shelf. No new source type.
- **Short ingredients:** stock can't go below 0 (`products_stock_check`). The sale takes what is
  there, notes the shortfall on the row, and still goes through. (Owner's call was "don't refuse";
  the earlier "go below 0" was changed because the database forbids it.)
- **Undo:** removing a sale or undoing a delivery gives the ingredients back (the rows with that
  reference). A refund "back to stock" of a dish puts nothing back (cooked food) and takes no cost
  back.
- **Rules:** turning Made to order on needs stock 0 (so its value has left the books); a made-to-
  order dish can't be made in batches; Made to order implies Sold to customers.
- **Website:** made-to-order dishes show as in stock and can be ordered.

## Not in this change

Kitchen count and food-cost report, combos/kits, milk in a can, returnable containers.

## Left to the builder

Screen wording, where the two switches sit in the product form, how the till marks a dish.
