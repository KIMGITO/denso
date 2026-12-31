# Saved items and product options on the shop website

Date: 2026-12-31. Job 2 of the online store improvements (job 1 was cart and stock alerts,
`2026-12-31-cart-and-stock-alerts-design.md`).

## Why

Shoppers should find things faster and come back to buy again. Two gaps today:

- There is no way to keep a product for later. A shopper who likes something but isn't ready
  loses it.
- A shop that sells one thing in several sizes or flavours (Fresh Milk 500 ml, 1 L, 2 L) shows
  each as its own card, so the shop page fills with near-identical cards and the shopper has to
  compare them by hand.

## How products work today (what this builds on)

- Every product is one row in `products` with its own price, stock, unit, picture, website
  switch (`show_on_website`) and "was" price (`website_was_price`). Sizes are already separate
  products, with separate stock in the till, recipes, stock reports and books.
- The website gets its whole catalogue from the storefront JSON (`get_public_storefront` /
  `get_preview_storefront`; the `products` array is built in the latest redefinition, first seen
  in `20261218001_website_stock_hold.sql`). The website `Product` type is in `website/src/api.ts`.
- The app sets the website "was" price per product in **Online Store → Settings**
  (`src/features/OnlineStoreView.tsx`, `SettingsTab`, direct `products` update).
- Job 1 added a server copy of a signed-in shopper's cart (`website_carts`, `save_my_cart`,
  `my_cart`, sync in `website/src/store.ts`) and back-in-stock requests per product. Saved items
  follow the same pattern.

## Decisions made by the owner

1. **Options are a website grouping, not real variants.** Existing products are linked into a
  group; each option stays its own product with its own price, stock, picture, URL and stock
  alert. Till, stock, recipes, orders, receipts and books do not change.
2. **Saved items are for anyone, synced.** Guests save on the device; on sign-in the list merges
  into the account and follows the shopper to other devices.
3. **Group cards say "Choose size"** and open a small sheet to pick the option before adding.

## Goals

- Staff can group products for the website by giving them the same group name and each one an
  option name.
- The shop grid, search and category pages show one card per group.
- The product page lets the shopper switch option with buttons.
- A heart on cards and the product page saves the exact product (option).
- The existing **Saved items** page follows a signed-in shopper to other devices.

## Non-goals

- Real variants sold as one product in the till.
- Add-ons chosen per order ("no ice", "extra sugar").
- Emails about saved items (price drop, back in stock). Back-in-stock stays the job 1 button.
- Shop owners seeing which items are saved most.

## Anti-goals (a failure even if it works)

- Any change to how stock, sales, orders or the books count a product (money rules).
- A link to a product (`/products/<slug>`) that stops working or starts showing another product.
- A group card that says "sold out" while one of its options can still be bought, or the reverse.
- A shopper's saved list showing a product the shop has hidden or deleted.

## Approaches considered

- **A. Website grouping (picked).** Two text columns on `products`; the website folds products
  with the same group into one card. Small, no risk to money records, works with everything
  built per product (stock holds, alerts, reviews, SEO pages).
- **B. Real variants.** One product with sizes inside. Touches POS, stock, recipes, orders,
  receipts, books and reports: weeks of work and risk to money records. Rejected by the owner.
- **C. Add-ons.** Per-order extras with an added price and no stock. Suits cafes, not the
  size/flavour problem. Out of scope.

For saved items: **anyone, synced (picked)** vs signed-in only. Picked so guests can use the heart
without an account; the job 1 cart sync shows the pattern.

## Design

### Data

- `products.website_group text NULL` and `products.website_option text NULL`, both trimmed,
  at most 60 characters, empty saved as NULL. A product is in a group only when
  `website_group` is set. `website_option` is the button label; when it is empty the button
  shows the product name.
- Grouping is per business and case-insensitive on the trimmed group name.
- New table `website_saved_items` (account_id → `customer_accounts`, business_id, product_id →
  `products`, created_at), primary key (account_id, product_id). RLS on, no client grants, the
  `trg_zz_plan_read_only` trigger (grants_check rule 6), same as `website_carts`.
- RPCs, granted to `authenticated`, refusing guests and shoppers with no account through the job 1
  helper `fn_shopper_account`:
  - `save_item(p_product_id uuid)`: the product must be in this shopper's shop and on the
    website (not deleted, `show_on_website`, `sold_to_customers`); in stock is not required.
    At most 100 saved per account (the oldest is not dropped; the call refuses with a clear message).
  - `unsave_item(p_product_id uuid)`.
  - `merge_saved_items(p_product_ids uuid[])`: adds the device's list on sign-in, skipping
    products that fail the rule above and stopping at 100. Returns the account's full list.
  - `my_saved_items()`: product ids still on the website for the shopper's current business,
    newest first. Rows for hidden or deleted products are not returned (kept, so they come back
    if the product is shown again), and rows from another branch are not returned.
- Storefront JSON: each product gets `group` and `option` (null when not grouped). An older
  database without them means no grouping.

### App (staff)

- **Online Store → Settings**, in the product list that already holds the "was" price: per
  product a **Group** box (a `SearchableDropdown` of this shop's existing groups that also takes a
  new name) and an **Option name** `Input`. Saved straight to `products`, like the was price.
  A short line explains: "Products with the same group show as one item on your website, with a
  button for each option."
- The till and Inventory screens do not change.

### Website

- **Folding:** one helper turns the product list into display items. Products with the same
  group (case-insensitive) become one item; ungrouped products stay single. Options are sorted
  by price, then option name. The item:
  - name = the group name as typed on its first option (by sort),
  - price = the lowest-priced option that can be bought; shown "from KSh 65.00" when the
    options' prices differ, plain otherwise,
  - picture = the first buyable option's picture, else the first option with a picture,
  - sold out only when every option is sold out,
  - category = the first option's category: one card per group overall, even when options sit
    in different categories (search still finds it by any option's name),
  - "was" price and offer badge only when the option giving the "from" price has its own was
    price, so the card never shows an offer that doesn't apply to the price it shows.
- **Add on a group card (owner's decision):** the card's button says **Choose size** and opens a
  small sheet with the option buttons, quantity and Add to cart. Sold-out options are greyed.
  Ungrouped cards keep today's Add button and stepper. This holds everywhere the shared card is
  used (grid, carousels, home sections, adverts, campaign pages).
- **Shop grid, home sections, category pages, search, related products:** use display items.
  Search matches the group name and every option's name. A home picture spot or advert that
  names one product shows that product's group card, opening that option.
- **Product page:** `/products/<slug>` keeps naming one product. When it is in a group, a row of
  option buttons shows under the price. Picking one moves to that option's URL (replace, not a
  new history entry), and price, was price, picture, stock, quantity limit, description, reviews
  and the **Tell me when it's back** button all follow it. Sold-out options are shown greyed and
  can still be picked (to ask for an alert). "Add to cart" adds that option.
- **Cart, checkout, orders, emails:** unchanged; they name the product as it is.
- **Saved items already exist on the device** (found while planning): the heart on every card
  and on the product page (`SaveButton` in `website/src/pages/ProductCard.tsx`), the **Saved
  items** page at `/saved` (`SavedPage` in `website/src/pages/ExtraPages.tsx`), the header heart
  with a count (`website/src/Layout.tsx`), all reading `useSaved` (`website/src/store.ts`,
  `localStorage` key `kaykays-saved`, one list for every branch). This job keeps all of that and
  adds the account sync; there is **no new Account tab** (one place per feature).
- **Heart:** on a group card it saves the option the card opens; on the product page the chosen
  option. Signed in: `save_item` / `unsave_item` straight away, and the device list changes too.
  On sign-in, `merge_saved_items` with the device list, then the device list is replaced by the
  result. A 101st save shows the server's message as a toast and the heart stays empty.
- **Per branch on the device:** the device keeps one list per shop slug (the old single
  `kaykays-saved` list is moved to the current shop on first load), so switching branch never
  deletes a guest's saves; the merge on sign-in sends only the current branch's list.
- **Saved items page:** keeps its look. Its line changes from "Products you've saved on this
  device." to "Products you've saved." for signed-in shoppers. Hidden or deleted products already
  drop off (the page only shows products in the storefront). Grouped products show as their own
  option cards here, not folded, so the shopper sees exactly the size they saved.

### Errors and edge cases

- Saving while signed out works offline-first: the device list changes even if the shopper never
  signs in.
- A server error on save/unsave keeps the device change and shows a short "Couldn't save, try
  again" note; the next sign-in merge repairs the account list.
- A product hidden from the website disappears from the Saved list and from its group; a group
  with one product left shows as a plain product (no option buttons).
- Plan read-only shops: save/unsave error the same way cart saves do (project rule).

### Tests

- Database test `supabase/tests/website/saved_items_test.sh` (style of
  `cart_stock_alerts_test.sh`): guests refused, other shop's product refused, hidden product
  refused, limit of 100, merge skips bad ids and stops at 100, `my_saved_items` hides hidden or
  deleted products and other branches, storefront JSON carries group/option, permissions test
  still passes.
- App unit tests for the folding helper (`src/test/` style): from-price, sold-out rule, sort,
  case-insensitive grouping, one-left group, search matching option names.
- `npm run website:lint`, `npm test`.

### Documents

User Guide (Online Store settings and website parts), Technical Documentation (new table, RPCs,
storefront fields), public User guide online shop section; rebuild PDFs; To finish list entry.

## Left to the builder

- Exact component split for the option buttons and heart; follow existing website components.
- Where the folding helper lives (next to `cartRules.ts` is a fine place).
- The migration number (next free after `20261231088`).

## Calls I made (not the owner)

- One card per group overall, under the first option's category.
- Guest saved lists kept per branch on the device; sign-in merges the current branch only.
- Offer badge on a group card only when the "from"-price option has its own was price.

- Group and option boxes in **Online Store → Settings**, beside the was price, not the
  Inventory product sheet, because they only affect the website.
- "from" price, sort by price, sold-out-only-when-all rule, limit of 100 saved items.
- Saved rows for hidden products are kept but not shown.
- No Account tab: the existing `/saved` page is the one place (found already built while planning).
