# Companies & branches, Part B: one website per company — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each company has one website address (its main branch's). The other branches appear only in that site's branch picker. Prices, stock and delivery places come from the picked branch, the cart re-prices when the shopper switches, and points show per branch plus a total.

**Architecture:** No new address tables. The main branch's `website_slug` and `website_domains` are the company's address. A non-main branch's `website_slug` stays as its internal **store key**, used by the picker and `?store=`. `resolve_website_host` sends any non-main address to the company's home with `store=<key>`. The Worker adds the key to the redirect, and the website reads it once and remembers it. A DB guard keeps own domains on the main branch only. Cart logic moves into pure functions in `website/src/cartRules.ts`.

**Tech Stack:** Postgres/Supabase migrations (plpgsql), bash + psql tests (`supabase/tests/promotions/lib.sh`), Cloudflare Worker (TypeScript), React website (Vite, zustand), app tests in `src/test/runTests.ts` (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-05-companies-branches-website-design.md` (sections 3 and 5). Part A is done (`20261230001_company_branch_names.sql`: `businesses.is_main`, `tenant_id`, one main per tenant).

## Global Constraints

- The DB enforces every rule. The app only explains it.
- Any new table or function the app reads needs its GRANT. Run `bash scripts/check-live-grants.sh` after pushing.
- New migration file: `supabase/migrations/20261231001_company_website.sql`. Use `CREATE OR REPLACE`, so it is safe to run twice. Put a rollback note at the top, like 20261230001.
- Shared components only (`SearchableDropdown`, `Input`, `Switch`...). No raw `<select>`.
- Money uses `formatPrice`/`website/src/numbers.ts`, never `toFixed`.
- Do not touch `20261225002_customer_join_shop.sql` or `switch_my_store` (Part C replaces them). Any zone fix goes in the new migration.
- No deploys, no live DB push. Finish with a To finish list in `docs/TO_FINISH.md`.
- Commits: only this plan's files, and no Claude attribution lines.
- Shopper-facing text must never name another company or say "Denso".
- Tests: `DB=partb_test bash supabase/tests/promotions/rebuild.sh` builds a test DB. The container is shared with another session, so wrap rebuilds in a retry loop.

## Review Focus

1. **Main branch's shop is off, another branch's is on.** The company address still serves the shop, with the first open branch by name. It must never return "closed" while a branch takes orders. Test in Task 1.
2. **A branch's old own domain or old address.** The visitor lands on the company home with that branch picked, not on a 404 or "closed". Test in Task 1 (domain moved to main; old slug redirect carries `store`).
3. **A stale `?store=` value** (bad characters, or another company's key). It is ignored and the company's own shop loads. `loadStartingStore` already rejects foreign keys; Task 2 adds the test.
4. **The cart after two switches (A → B → A).** Lines B didn't stock come back as normal lines at A, at A's price. Test in Task 3.
5. **The saved delivery area after a switch.** It is never another branch's area. It is shown and used only if it belongs to the picked branch. Test in Task 5.

---

### Task 1: Company address in the database

**Files:**
- Create: `supabase/migrations/20261231001_company_website.sql`
- Create: `supabase/tests/website/company_website_test.sh` (copy the setup style from `supabase/tests/website/domains_seo_test.sh`)

**Interfaces:**
- Produces:
  - `public.fn_company_main(p_business_id uuid) RETURNS uuid`: the main branch of the same tenant. A branch with no tenant returns itself. SECURITY DEFINER, `search_path=''`, service_role only.
  - `public.fn_company_shop_branch(p_business_id uuid) RETURNS uuid`: the branch the company address serves. That is the main branch if its shop is open (`fn_website_shop(id)->>'open'`), else the first open same-tenant branch with a `website_slug`, ordered by name. NULL if none.
  - `resolve_website_host` redirect answers can carry a `store` key: `{kind:'redirect', host, store?: text}`.
  - `website_address_info(p_business_id)` gains `is_main boolean`, `company_home text` (main's home host) and `store_key text` (this branch's slug).
  - `get_public_storefront` → `stores[]` items gain `isMain boolean`. The list keeps only branches whose shop is open.

- [ ] **Step 1: Write failing tests** in `company_website_test.sh`. Setup: one tenant with main branch M (slug `acme`) and branch W (slug `acme-west`), both open. A second tenant X (slug `xco`). An active domain `shop.acme.test` on M. Assertions:
  - `resolve_website_host('acme-west.<platform>')` = `{kind:redirect, host:'shop.acme.test', store:'acme-west'}`
  - `resolve_website_host('acme.<platform>')` redirects to `shop.acme.test` with no `store`
  - `resolve_website_host('shop.acme.test')`.kind = `shop`, slug `acme`
  - Turn M's shop off: `resolve_website_host('shop.acme.test')` → kind `shop`, slug `acme-west`
  - Turn both off: kind `closed`
  - Inserting a `website_domains` row for W raises `Only the main branch holds the company's web addresses`. Both `website_domain_start(W, ...)` and `website_domain_set_primary(W, ...)` raise the same error.
  - Old slug: rename W's slug to `acme-w2`, then `resolve_website_host('acme-west.<platform>')` → redirect with `store:'acme-w2'`
  - Back-fill: a domain row seeded on W before the migration runs ends up on M with `is_primary=false` (seed it, re-run the migration file, check)
  - `get_public_storefront('acme')->'stores'` has 2 items, exactly one `isMain`, and none from X. With W's shop off it has 1 item.
  - `website_address_info(W)` → `is_main=false`, `company_home='shop.acme.test'`, `store_key='acme-west'`
  - `get_public_directory()` lists `acme` once and never `acme-west`

- [ ] **Step 2: Run** `bash supabase/tests/website/company_website_test.sh` against `partb_test`. Expected: FAIL, functions missing.

- [ ] **Step 3: Write the migration.**
  - Add the two `fn_company_*` functions.
  - Add a check at the start of `fn_website_domain_rules` (copy the latest body from 20261226001): when `NOT (SELECT is_main FROM businesses WHERE id = NEW.business_id)`, raise the error message above. Do the same at the start of `website_domain_start` and `website_domain_set_primary`.
  - Back-fill: move each non-main branch's domain rows to its main branch, with `is_primary=false`, while the main has fewer than 5. Raise a NOTICE for each row left behind.
  - `fn_website_home_host(id)`: compute for `fn_company_main(id)`.
  - `resolve_website_host`:
    - After finding `v_id` (directly or through `website_slug_history`): if `v_id` is not main, return a redirect to `fn_website_home_host(v_id)` with `'store', <current slug of v_id>`.
    - On the main branch, serve `fn_company_shop_branch(v_id)`'s slug and its open/orders_open state.
  - `get_public_storefront` / `fn_public_storefront_data`: in `stores`, add `isMain` and the open filter.
  - `get_public_directory`: main branches only.
  - `website_address_info`: the three new keys.

- [ ] **Step 4: Run the new test**, then the neighbours: `domains_seo_test.sh`, `tenants_test.sh`, `shop_access_test.sh`, `saas/branch_names_test.sh`. Expected: all PASS.

- [ ] **Step 5: Commit**: `feat: one website address per company, branch addresses redirect with the branch picked`.

### Task 2: Worker and website carry `?store=`

**Files:**
- Modify: `website/worker/hosts.ts` (the `HostAnswer` redirect type and `redirectTo`)
- Modify: `website/worker/index.ts:181`
- Modify: `website/src/api.ts` (startup: read `store`)
- Modify: `website/src/stores.ts`, `website/src/main.tsx` (call the reader once before the first fetch)
- Test: `src/test/runTests.ts`

**Interfaces:**
- Consumes: Task 1's redirect `store` key.
- Produces:
  - `redirectTo(url: URL, host: string, store?: string): string`. It sets `store` in the query, replacing any existing value, and keeps the path and the other query values.
  - `takeStoreParam(): void` in `api.ts`. If `?store=` matches `^[a-z0-9-]{1,60}$`, it calls `rememberStore(value)`. It always removes the param with `history.replaceState`.

- [ ] **Step 1: Failing tests** in runTests:
  - `redirectTo(new URL('https://a.x/p?q=1'), 'b.y', 'acme-west')` === `'https://b.y/p?q=1&store=acme-west'`
  - Without `store`, the output is the same as today.
  - The Worker test (same style as the existing `websiteWorker` cases) gets a stubbed redirect answer with `store` and returns a 301 whose Location contains `store=acme-west`.
  - `loadStartingStore` with a picked key that the loaded site's `stores` doesn't include (another company's) falls back to `WEBSITE_SLUG`.
- [ ] **Step 2: Run** `npm test`. Expected: the new cases FAIL.
- [ ] **Step 3: Implement.** Bad `store` values are dropped silently.
- [ ] **Step 4: Run** `npm test` and `./node_modules/.bin/tsc -p website`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: website opens with the branch from a branch link picked`.

### Task 3: The cart re-prices on a branch switch and flags missing lines

**Files:**
- Modify: `website/src/cartRules.ts`
- Modify: `website/src/api.ts:278` (`CartLine` gains `name?: string`)
- Modify: `website/src/stores.ts` (`changeStore` uses `rehomeCart` and returns `{ missing: number }`, not `dropped`)
- Modify: `website/src/store.ts` (`useCart` add: store `name` from the product)
- Modify: `website/src/pages/CartPage.tsx` (missing lines and the checkout total)
- Modify: whoever shows the switch message (grep `dropped`)
- Test: `src/test/runTests.ts`

**Interfaces:**
- Produces (pure, in `cartRules.ts`):
  - `rehomeCart(lines: CartLine[], from: Product[], to: Product[]): CartLine[]`. Each line maps by normalised name (`line.name ?? from-product.name`) to the `to` product id. A line with no match keeps its old id and its `name`, so it can match again on switching back. It never drops a line.
  - `splitCart(lines: CartLine[], products: Product[]): { ready: {line, product}[]; missing: CartLine[] }`. A line is `ready` when its product id is in `products` and `inStock`.
- Prices always come from the current `products`, so re-pricing needs no stored price. Never put a price on `CartLine`.

- [ ] **Step 1: Failing tests:**
  - A → B: a line for "Milk 1L" moves to B's Milk id. Its subtotal from `splitCart(...).ready` uses B's price (A 60.00, B 65.00 → 65.00).
  - B doesn't sell "Bread": `rehomeCart` keeps it, and `splitCart` puts it in `missing`.
  - A → B → A: Bread is `ready` again at A's id and price.
  - A product out of stock at B counts as `missing`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement**, then wire it in:
  - CartPage lists `missing` lines under a heading `Not at <branch name>`, each with Remove.
  - Subtotal, `placeOrder` items and the checkout button use `ready` only.
  - The button text is `Remove items not at <branch>` (disabled) when `ready` is empty.
  - After a switch, the message reads `<n> items aren't sold at <branch>. They're kept in your cart in case you switch back.`
- [ ] **Step 4: Run** `npm test` and the website tsc. Expected: PASS. In the browser (dev, `VITE_DEMO_SHOP=1` or the test shop), switch branches with 2 items and check both prices and flags.
- [ ] **Step 5: Commit**: `feat: cart re-prices on branch switch and keeps items the branch doesn't sell`.

### Task 4: Points per branch plus a total

**Files:**
- Modify: `supabase/migrations/20261231001_company_website.sql` (append `get_my_rewards`)
- Modify: `website/src/api.ts` (`Rewards`), `website/src/pages/RewardsTab.tsx`
- Test: `supabase/tests/website/company_website_test.sh`

**Interfaces:**
- Produces: `get_my_rewards()` keeps every current key and adds:
  - `branches: [{name, slug, points, current}]`. These come from `customer_account_stores` (plus the current customer) joined to non-deleted `customers`, limited to branches of the account's current tenant and ordered by name.
  - `totalPoints int`.
- The TS fields are `branches?: {name:string; slug:string|null; points:number; current:boolean}[]` and `totalPoints?: number` (missing on an older database).

- [ ] **Step 1: Failing test.** A shopper earns 100 points at M (set `customers.loyalty_points`), switches to W and earns 40. Then `get_my_rewards()` as that shopper returns `points=40`, `totalPoints=140`, two branches with `current` true for W only. A third branch at tenant X with points on the same account is not listed. `redeem_my_points(100)` at W fails (only 40 there).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** RewardsTab shows the total, then one row per branch (`Westlands 40 pts · this branch`). Under it: `Points can be used at the branch where you earned them.` With one branch, show the plain view as today.
- [ ] **Step 4: Run the test** and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit**: `feat: points shown per branch with a total`.

### Task 5: Trace and fix delivery places from other branches

**Files:**
- Test: `supabase/tests/website/company_website_test.sh` (and `shop_access_test.sh` if the cause is the switch)
- Modify: whichever file the trace shows. Suspects, in order:
  1. `customer_accounts.delivery_zone_id` kept from the old branch (website `Layout.tsx:400`, `AccountPage.tsx:65`, `DeliveryLocationFields`)
  2. `switch_my_store` restoring `v_store.delivery_zone_id` from a row of another branch
  3. The staff app's delivery or rider-zone lists not filtered by `business_id`

Use superpowers:systematic-debugging. Reproduce it before changing anything.

- [ ] **Step 1: Failing tests.**
  - The account at M has zone `Z_M` saved. After `switch_my_store('acme-west')`, `customer_accounts.delivery_zone_id` is NULL or belongs to W.
  - `get_public_storefront('acme-west')->'deliveryZones'` ids = W's active zones exactly.
  - `place_online_order...` at W with `p_zone_id = Z_M` raises `Please choose your delivery area.`
  - Add a DB guard: a trigger on `customer_accounts` and `customer_account_stores` sets `delivery_zone_id` to NULL when the zone's `business_id` differs from the row's `business_id`.
- [ ] **Step 2: Run.** Record which assertion fails; that is the cause. If none fail, trace the staff app: grep `delivery_zones` in `src/` for queries without `.eq('business_id'`, and add the filter.
- [ ] **Step 3: Fix the cause** and add the guard trigger in the Part B migration.
- [ ] **Step 4: Run** the website tests and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit**: `fix: delivery places only from the picked branch`.

### Task 6: App screens explain the company address

**Files:**
- Modify: `src/components/website/WebAddressCard.tsx`
- Modify: `src/features/website/PublishingScreen.tsx` / `useReadiness.ts` if they treat a missing domain on a branch as a problem

**Interfaces:**
- Consumes: Task 1's `is_main`, `company_home` and `store_key` from `website_address_info`.

- [ ] **Step 1:** Add a test to `npm test` (same source-text style as the existing RewardsTab check at runTests:1411), or a small pure helper `addressView(info)` → `'company' | 'branch'` with a test. For a non-main branch it returns `branch`.
- [ ] **Step 2: Implement.**
  - When `is_main=false`, the card shows `This branch is in your company's website at <company_home>. Shoppers pick it in the branch picker.`
  - It also shows a copyable branch link `https://<company_home>/?store=<store_key>`.
  - It keeps the store-key edit, labelled `Branch link name`.
  - It hides the own-domain section.
  - Readiness does not flag a missing domain on a non-main branch.
- [ ] **Step 3: Run** `npm test` and `./node_modules/.bin/tsc --noEmit`. Expected: PASS. Then check it in the browser on a test branch.
- [ ] **Step 4: Commit**: `feat: branch website card points to the company address`.

### Task 7: Full run and To finish

- [ ] Rebuild `partb_test` and run: every `supabase/tests/website/*.sh`, plus `saas/branch_names_test.sh`, `saas/tenants`-related tests and `permissions/permissions_test.sh`. Run `npm test` and both tsc builds. All must pass. Record the counts.
- [ ] Add the To finish list to the top of `docs/TO_FINISH.md`:
  1. Live SQL: count domain rows on non-main branches. Any row left behind gets a NOTICE in step 2.
  2. `bash scripts/db-push.sh` (test), `npm run ship`. Then open a branch's old address and check that the company site opens with that branch picked.
  3. **You:** on Denso Test, put 2 items in the cart, switch branch, and check the prices and the "Not at" list. Check that the points tab shows per branch.
  4. `npm run promote`, then `bash scripts/check-live-grants.sh`.
- [ ] Commit only this plan's files: `docs: Part B to finish steps`.
