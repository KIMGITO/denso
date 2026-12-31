# Saved Items and Product Options Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shop websites fold sizes/flavours of one thing into a single card with option buttons, and a signed-in shopper's saved items follow them across devices.

**Architecture:** Two nullable text columns on `products` (`website_group`, `website_option`) flow out through the storefront JSON; one pure website helper folds the product list into display items that every list screen uses. Saved items keep the existing device list (`useSaved`) and add a server table with SECURITY DEFINER RPCs, synced on sign-in like the job 1 cart.

**Tech Stack:** Supabase Postgres (migrations, plpgsql RPCs, RLS), React + zustand website (`website/src`), React app (`src`), bash DB tests (`supabase/tests/promotions/lib.sh`), app unit tests (`src/test/runTests.ts`).

**Spec:** `docs/superpowers/specs/2026-12-31-saved-items-and-product-options-design.md`

## Global Constraints

- Till, stock, recipes, orders, receipts and books do not change. No money movement in this job.
- Money shown with the website number helpers (`website/src/numbers.ts`, `formatPrice`), never `toFixed`.
- App screens use shared components: `SearchableDropdown`, `Input` (component rule).
- Every new table with `business_id` gets RLS on, `REVOKE ALL` from anon/authenticated, and the `trg_zz_plan_read_only` trigger (`grants_check.sql` rule 6).
- RPCs refuse guests and shoppers with no account via the job 1 helper `fn_shopper_account('save items')`.
- Group and option text: trimmed, at most 60 characters, empty stored as NULL; grouping case-insensitive on the trimmed name, per business.
- Saved items: at most 100 per account; a product may be saved when not deleted, `show_on_website` and `sold_to_customers` (in stock not required).
- Owner's decision: a group card's button reads **Choose size** and opens a sheet with the option buttons, quantity and Add to cart.
- Run DB tests with `C=supabase_db_isms-staff_5_` (local container name).
- Never credit Claude in commits.

## Review Focus

1. Group names that differ only in case or spaces ("Fresh Milk" and "fresh milk ") fold into one card. Pinned in Task 2 (`fold: case and spaces`).
2. A group where only one option is still on the website shows as a plain product with today's Add button, no option row. Pinned in Task 2 (`fold: one left is plain`) and Task 3 (card uses `options.length > 1`).
3. A home picture spot or advert naming one option of a group still opens that option, not the cheapest. Pinned in Task 2 (`foldFor: keeps the named option`).
4. A guest's saved list survives a branch switch and comes back on switching back; the old single list is not lost on upgrade. Pinned in Task 4 (`saved: per shop`, `saved: old list moves`).
5. A signed-in shopper saving a product the shop hid since the page loaded gets the server's refusal as a toast and the heart stays empty. Pinned in Task 1 (`hidden product refused`) and Task 4 (toggle rolls back on error).

---

### Task 1: Database: grouping columns, saved items table and RPCs

**Files:**
- Create: `supabase/migrations/20261231089_saved_items_product_options.sql`
- Create: `supabase/tests/website/saved_items_test.sh`

**Interfaces:**
- Consumes: `fn_shopper_account(p_what text) RETURNS public.customer_accounts` from `20261231088` (raises 'Sign in to %.' for guests or no account; call it with 'save items'), `fn_block_when_read_only`, `fn_public_storefront_data(text)`.
- Produces:
  - `products.website_group text`, `products.website_option text` (CHECK length ≤ 60; a BEFORE INSERT/UPDATE trigger trims and turns '' into NULL).
  - Storefront product JSON gains `'group', p.website_group, 'option', p.website_option`.
  - `save_item(p_product_id uuid) RETURNS void`
  - `unsave_item(p_product_id uuid) RETURNS void`
  - `merge_saved_items(p_product_ids uuid[]) RETURNS uuid[]` (the full list after merging, newest first)
  - `my_saved_items() RETURNS uuid[]` (newest first)

- [ ] **Step 1: Write the failing test** `supabase/tests/website/saved_items_test.sh`, same setup style as `cart_stock_alerts_test.sh` (shopper ann, guest, business B1, a second business B2 with product Q). Checks:
  - `ok "save" "$(as ann "select save_item('$P')")"`; `eq "listed" "$(as ann "select my_saved_items()::text")" "{$P}"`
  - saving twice keeps one row; `unsave_item` removes it
  - `has "guest refused" "$(as guest "select save_item('$P')")" "Sign in"`
  - `has "other shop refused"` for Q; `has "hidden product refused"` after `show_on_website=false`; same for `sold_to_customers=false` and a soft-deleted product
  - sold-out product (stock 0) can be saved
  - hidden after saving: `my_saved_items()` no longer lists it; shown again: listed again
  - branch switch: account's business_id set to B2 → `my_saved_items()` is `{}`; back to B1 → listed
  - limit: insert 100 rows directly, then `has "101st refused" ... "100"`
  - `merge_saved_items(array[P, Q, hidden, P2])` returns P2 and P only (newest first), stops at 100
  - storefront: `eq "group in storefront" "$(sql "select fn_public_storefront_data('mainshop')->'products' ... ->>'group'")" "Fresh Milk"` after `update products set website_group='  Fresh Milk ', website_option='1 L'`; stored value is `Fresh Milk`; `website_group=''` stores NULL; 61 characters refused
  - clients closed: `has "no direct read" "$(as ann "select * from website_saved_items")" "permission denied"`
- [ ] **Step 2: Run it, see it fail**: `C=supabase_db_isms-staff_5_ bash supabase/tests/website/saved_items_test.sh` → fails (function save_item does not exist).
- [ ] **Step 3: Write the migration.** Table `website_saved_items (account_id uuid REFERENCES customer_accounts(id) ON DELETE CASCADE, business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (account_id, product_id))`, index on (account_id, business_id, created_at desc). The business is the product's business. Storefront fields added with a `pg_temp` text-patch helper copied from `20261231078` (`mto_patch`), patching `fn_public_storefront_data(text)` after `'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) > 0`. Grants: the four RPCs to `authenticated` only. Refusal texts: "Sign in to save items.", "That product isn't in this shop.", "That product isn't on the website.", "You can save up to 100 items."
- [ ] **Step 4: Apply and run**: apply the migration to `promo_test` the way job 1 did (`psql` into the container), then run the test → all pass; also `C=supabase_db_isms-staff_5_ bash supabase/tests/permissions/permissions_test.sh` → all pass.
- [ ] **Step 5: Commit** both files: `feat: database for saved items and website product groups`.

### Task 2: Folding helper

**Files:**
- Modify: `website/src/api.ts` (`Product` gains `group?: string | null; option?: string | null`)
- Create: `website/src/productGroups.ts`
- Create: `src/test/productGroupTests.ts`; Modify: `src/test/runTests.ts` (register like `runCartSyncTests`)

**Interfaces:**
- Produces:
  - `export interface ShopItem extends Product { options: Product[]; fromPrice: boolean }`. `options` holds every option, sorted, with length 1 for an ungrouped product; the item's own fields are the representative option's (its `id` is the option the card opens).
  - `export function foldProducts(products: Product[]): ShopItem[]`, keeping first-appearance order of groups in the input.
  - `export function foldFor(product: Product, products: Product[]): ShopItem`: the item for a named product, with that product as the representative.
  - `export function groupOptions(product: Product, products: Product[]): Product[]`: the sorted options of a product's group (just `[product]` when ungrouped).
  - `export function matchesSearch(item: ShopItem, q: string): boolean`: group name or any option name, case-insensitive.

Rules (from the spec): group key is `group.trim().toLowerCase()`. Options are sorted by price, then option label (`option ?? name`). The representative is the first buyable option (`inStock`), else the first. `name` is the group name as typed on the first option by sort. `image` is the representative's, else the first option with an image. `inStock` is true when any option is. `fromPrice` is true when the prices differ. `wasPrice` is kept only when the representative has one. `category` is the first option's.

- [ ] **Step 1: Write failing tests** in `src/test/productGroupTests.ts`, named:
  - `fold: ungrouped stay single`: 2 plain products → 2 items, each `options.length === 1`, `fromPrice false`
  - `fold: case and spaces`: groups "Fresh Milk" and "fresh milk " → 1 item
  - `fold: from price`: options 65/120 → `price 65`, `fromPrice true`; equal prices → `fromPrice false`
  - `fold: sold-out cheapest`: 65 sold out, 120 in stock → representative is the 120 option, `inStock true`
  - `fold: all sold out`: `inStock false`, representative is the cheapest
  - `fold: was price only from its own option`: wasPrice on the 120 option only, representative is 65 → `wasPrice` null
  - `fold: one left is plain`: group with one product → `options.length === 1`
  - `foldFor: keeps the named option`: `foldFor(the 120 option)` → `id` is the 120 option, `options.length 2`
  - `search: option names`: query "1 L" matches the item
- [ ] **Step 2: Run** `npm test` → the new tests fail (module not found).
- [ ] **Step 3: Implement** `website/src/productGroups.ts` with the signatures above.
- [ ] **Step 4: Run** `npm test` → all pass; `npm run website:lint` → exit 0.
- [ ] **Step 5: Commit**: `feat: website folds grouped products into one item`.

### Task 3: Website shows groups (cards, Choose size sheet, product page)

**Files:**
- Modify: `website/src/pages/ProductCard.tsx` (card takes `ShopItem | Product`; `PriceLine` shows "from" when `fromPrice`; Choose size button)
- Create: `website/src/pages/OptionPicker.tsx` (`OptionButtons` row and `ChooseOptionSheet`)
- Modify: `website/src/pages/ShopPage.tsx`, `ProductCarousel.tsx`, `HomeSections.tsx`, `HomeShowcase.tsx`, `ExtraSections.tsx`, `ProductLooks.tsx`, `website/src/ads/CampaignPage.tsx` (list screens pass folded items; single-product spots use `foldFor`)
- Modify: `website/src/pages/ProductPage.tsx` (option row, related products folded and excluding the current group)
- Leave unchanged: `SavedPage` (shows saved options unfolded, per spec), cart, checkout

**Interfaces:**
- Consumes: Task 2 `ShopItem`, `foldProducts`, `foldFor`, `groupOptions`, `matchesSearch`.
- Produces: `OptionButtons({ options, selectedId, onPick }: { options: Product[]; selectedId: string; onPick: (p: Product) => void })`; `ChooseOptionSheet({ item, onClose }: { item: ShopItem; onClose: () => void })`.

- [ ] **Step 1: Card.** When `options.length > 1`, the stepper is replaced by a **Choose size** button that opens `ChooseOptionSheet`. The sheet shows the group name, `OptionButtons` (label `option ?? name`, sold-out options greyed but pickable), price/was price of the picked option, the existing quantity control capped by `capQuantity`, and Add to cart (or `StockAlertButton` when the picked option is sold out). Use the existing sheet/dialog pattern in the website (e.g. `ConfirmSheet.tsx`) for focus and Escape. Card link and `SaveButton` use the representative's id. Price reads "from KSh 65.00" when `fromPrice`.
- [ ] **Step 2: Lists.** Every screen that maps a product list to cards folds first. Category counts on ShopPage count items, not products. Search uses `matchesSearch`. Sorts and filters (price, in stock, offers) apply to items by their representative fields. A spot naming one product id renders `foldFor(that product, products)`.
- [ ] **Step 3: Product page.** When `groupOptions(product).length > 1`, render `OptionButtons` under the price; `onPick` navigates to `productPaths` for that option with history replace. Everything else on the page already follows the product in the URL. Related products: fold, drop the current group's item.
- [ ] **Step 4: Check**: `npm run website:lint` → exit 0; `npm test` → all pass. Then run the website locally (`npm run website:dev`, test DB) against `promo_test` data or the dev shop, group two products and look at the grid, sheet and page. Note in the commit body that it was looked at, or say it wasn't.
- [ ] **Step 5: Commit**: `feat: website shows product options as one card with a size picker`.

### Task 4: Saved items follow the account

**Files:**
- Modify: `website/src/api.ts` (`saveItem`, `unsaveItem`, `mergeSavedItems`, `fetchSavedItems`)
- Modify: `website/src/store.ts` (`useSaved` keeps lists per shop slug; server calls when signed in; merge in `syncCartAfterSignIn`'s sign-in path; reload on branch switch)
- Create: `website/src/savedLists.ts` (pure helpers for per-shop lists and the old-list move)
- Modify: `website/src/pages/ExtraPages.tsx` (`SavedPage` body line)
- Create: `src/test/savedListTests.ts`; Modify: `src/test/runTests.ts`

**Interfaces:**
- Consumes: Task 1 RPCs.
- Produces:
  - `saveItem(id: string): Promise<void>`, `unsaveItem(id: string): Promise<void>`, `mergeSavedItems(ids: string[]): Promise<string[]>`, `fetchSavedItems(): Promise<string[]>`. On an older database (function missing) the reads give `null`/no-op, as job 1's `fetchMyStockAlerts` does.
  - `savedLists.ts`: `type SavedLists = Record<string, string[]>`; `listFor(lists: SavedLists, slug: string): string[]`; `withList(lists: SavedLists, slug: string, ids: string[]): SavedLists`; `toggleId(ids: string[], id: string): string[]` (newest first, max 100); `migrateOldList(old: unknown, slug: string): SavedLists` (an old `{ ids: string[] }` value becomes `{ [slug]: ids }`).
  - `useSaved` keeps its `ids` and `toggle(productId)` API so `SaveButton`, `SavedPage` and `Layout` need no change. `toggle` changes the device list first, then calls the server when signed in (not a guest); on error it puts the list back and shows the error through `useToast`.

- [ ] **Step 1: Write failing tests** in `src/test/savedListTests.ts`:
  - `saved: per shop`: `withList` for "a" then "b" → `listFor(_, "a")` unchanged
  - `saved: old list moves`: `migrateOldList({ ids: ["x"] }, "a")` → `{ a: ["x"] }`; junk → `{}`
  - `saved: toggle newest first, max 100`
- [ ] **Step 2: Run** `npm test` → fails (module not found).
- [ ] **Step 3: Implement** `savedLists.ts`, the api functions, and the `useSaved` changes. Persist key stays `kaykays-saved` with a zustand `version: 1` and a `migrate` using `migrateOldList`. On sign-in (the same place the cart syncs): `mergeSavedItems(current list)` and replace the device list with the result. On branch switch (`switchMyStore` path, see the branch-switching rule): signed in → `fetchSavedItems()`; guest → the new slug's device list. `SavedPage` line: "Products you've saved." when signed in, else today's text.
- [ ] **Step 4: Run** `npm test` → all pass; `npm run website:lint` → exit 0.
- [ ] **Step 5: Commit**: `feat: saved items follow a signed-in shopper to other devices`.

### Task 5: App: group and option boxes for staff

**Files:**
- Modify: `src/features/OnlineStoreView.tsx` (`SettingsTab` product list beside the was price)
- Modify: `src/services/operations.ts` (audit labels `website_group: 'Website group'`, `website_option: 'Website option'`)

- [ ] **Step 1:** Add `website_group, website_option` to the `productQuery(...)` select and the row type. Per product row: a **Group** `SearchableDropdown` whose options are this shop's distinct groups (from the loaded rows), that also accepts a typed new name with `allowCustom={{ useLabel: (t) => `Use "${t}"`, maxLength: 60 }}` and a first item "No group" (value ''), and an **Option name** `Input`. Saved on blur with the same direct `products` update as the was price; a database refusal (over 60 characters) shows through the screen's existing error toast. Above the list, the line: "Products with the same group show as one item on your website, with a button for each option."
- [ ] **Step 2: Check**: `npm run lint` → exit 0; `npm test` → all pass.
- [ ] **Step 3: Commit**: `feat: staff group products for the website`.

### Task 6: Documents and To finish

**Files:**
- Modify: `documentation/current/02-user-guide.md` (Online Store settings: group/option boxes; website: Choose size, saved items sync), `documentation/current/04-technical-documentation.md` (columns, table, RPCs, storefront fields), `documentation/public/06-user-guide.md` (online shop section), `docs/TO_FINISH.md` (new entry at the top)
- Regenerate: `python3 documentation/tools/generate_reference.py`; rebuild `build_current_pdf.py` and `build_public_pdf.py`

- [ ] **Step 1:** Update the documents from the code as built; version line and date at the top of each edited document.
- [ ] **Step 2:** To finish entry: (1) `npm run ship`, then `bash scripts/check-live-grants.sh`; (2) in the test app, Online Store → Settings, give two products the group "Fresh Milk" and options "500 ml"/"1 L": the test shop shows one card "from KSh …" with **Choose size**; (3) pick each size in the sheet and on the product page: price, picture and URL change; (4) sign in on the test shop, save an item, open the shop on another browser signed in: it is in Saved items; (5) `npm run promote`, then `bash scripts/check-live-grants.sh`.
- [ ] **Step 3:** Rebuild generated tables and PDFs; commit: `docs: saved items sync and website product options`.
