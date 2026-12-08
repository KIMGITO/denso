# denso.co.ke home and plans pages: cheap plans, online store, books that keep themselves

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite the platform home page (`/`) and plans page (`/plans`) so they lead with low prices, the shop's own website and automatic stock and books. Plans and add-ons become bordered cards, and the comparison table uses coloured ticks and crosses.

**Architecture:** The pages stay server-built HTML in the Cloudflare Worker (`website/worker/`), with no scripts. Every price, plan name, trial length, grace period and "suggested" plan comes from `get_public_plans`. The suggested plan is a new `plans.suggested` column that the Console sets. Plan cards, add-on cards and the comparison table move into one new file shared by both pages. The shop picture is a real screenshot of the website's built-in demo grocery store.

**Tech Stack:** TypeScript Worker (plain template strings), Postgres migration plus a bash DB test, React Console screen, `tsx` test runner (`npm test`).

**Spec:** The owner's request of 2026-12-08 (below, under Brief). No separate spec file. This plan builds on `docs/superpowers/specs/2026-12-05-platform-pages-get-found-design.md`, whose rules still hold: server-built pages, no React, never claim what the code doesn't do, no trial button when the trial is off.

## Brief (owner, 2026-12-08)

- Home page: put low prices, the online store, and books and selling that run by themselves up front.
- The example receipt is a restaurant in Zimmerman (Nairobi).
- "A day in the shop" becomes "A day with Denso". Use the platform name from data, not a fixed word.
- The shop website is a top priority on the page: put it straight after the hero, with a picture of an example store.
- Plans and the free trial always read the values set in the Console. Nothing is typed into the page.
- Rewrite "Questions owners ask" to match how the app works now. Ask fewer, broader questions that still cover what a shop owner wants to know.
- Plans: cards with borders, 3 columns on a laptop, the one-off (perpetual) plan straight below them. The suggested plan is Pro, with a clear button.
- Add-ons: bordered cards, better laid out. Don't say add-ons need Pro: any plan can add them now (`20261231011`).
- What each plan includes is a ticked list.
- Comparison table: a tick or a cross in every cell, colour-coded. Rows start with what the smallest plan already has (all ticks), then what the next plan adds, and so on, so the ticks form a staircase.

## Global Constraints

- Money is shown with `formatPrice('KSh', n)` from `website/src/numbers.ts` (2 decimals). Never `toFixed`, `toLocaleString` or `Math.round` on an amount (CLAUDE.md number rules).
- The pages are server-built strings with no `<script>` except JSON-LD. Escape every value from data with `escapeHtml`.
- Every claim on the page must be true in the code today. Each copy task names the file that proves each claim; if a claim can't be proven, drop it.
- No trial button or trial words when `trial_enabled` is false or `app_url` is missing (`trialHref`/`trialLabel` already do this; reuse them).
- Copy: sentence case, no all-caps labels, no `→` on links, no em dashes, no emojis. Plain Kenyan-English verbs. Use the copy in this plan as written.
- The design keeps the brand: amber `#FFB020` band (dark `#FFA41B`), ink `#141414`, Schibsted Grotesk. Light and dark (`prefers-color-scheme`) both work.
- Commits carry no Claude attribution lines (owner rule, memory `no-claude-attribution`). Commit only the files each task names.
- Documentation rule: the docs that describe these screens are updated and their PDFs rebuilt in Task 6.
- New migration number: `20261231017` (the last one is `20261231016`).

## Design plan (frontend-design pass)

**Colour tokens** (added to `PLATFORM_CSS` in `platformLayout.ts`, light / dark):
- `--ok` `#1d7a3e` / `#5cc884`: tick
- `--no` `#b42318` / `#f08a7e`: cross
- `--line` (exists) `#e4e2dd` / `#2c2b28`: card borders
- `--band` (exists): suggested plan's top strip and the "Suggested" tag
- `--text` (exists): the suggested card's 2px border

**Type:** Schibsted Grotesk only, as now. Prices are 800 weight, `font-variant-numeric: tabular-nums`.

**Layout (home):**
```
[amber band] H1 + lead + [Try it free] See plans      | restaurant receipt (tilted paper)
[soft band]  H2 Your shop, open online                 | store screenshot: laptop frame, phone overlapping bottom-right
             what it does, what it costs (from data)
A day with Denso: dt/dd list (as now)
Plans: 3 compact cards in a row (suggested one marked), link to /plans
Questions owners ask: 7 <details>
```
**Layout (plans):**
```
H1, lead, Monthly | Yearly, trial line
[ Starter ][ Pro: suggested, ink border, amber strip ][ Pro Plus ]   <- 3 cols >= 60rem, 1 col below
[ Perpetual: full width, price left, ticks right ]                  <- straight under the grid
Add one part to any plan: bordered cards, auto-fit minmax(15rem,1fr)
Everything, plan by plan: table, ticks staircase, limits at the bottom
Before you pay
```
**Principles:** Spend the boldness on the store picture and the suggested card. Everything else stays quiet. Cards have a 1px `--line` border, 12px radius, no shadow and no hover lift. The suggested card is set apart by border weight and the amber strip, not by scale or shadow. Its button is filled ink; the others are outlined (`.btn.ghost`). No entrance animations.

**Review against defaults:** a 3-card pricing row with a "Most popular" badge is the stock SaaS pattern. The owner asked for cards and a suggested plan, so we keep both, but drop what makes the stock version: no gradient, no shadow, no scale-up, the tag reads "Suggested" in sentence case, and the cards stay as quiet as the rest of the page. Rows for the "Everything" table are grouped by the plan where each one starts, so the table shows where each plan begins.

## Review Focus

1. **No plan marked suggested** (Console cleared it, or old cached data without the field): every card looks the same, every button is outlined, and nothing breaks. Test in Task 3.
2. **A module no plan includes** (add-on only, e.g. `own_branch_name`): it shows in the table as the last row with crosses in every column, and its add-on card has no "Included in" line. Test in Task 3.
3. **Add-on price missing** (`addon_pct` not set, so price null): that module has no add-on card. The home page store section leaves out the add-on sentence instead of showing "KSh 0.00". Tests in Tasks 3 and 4.
4. **No perpetual plan, or two subscription plans only**: the grid still renders and no empty "one-off" block appears. Test in Task 3.
5. **Platform with no domain set** (`site.domain` null): the store picture shows no address text and the copy never says `yourshop.null`. Test in Task 4.

---

### Task 1: Suggested plan and billing days in the public plan data

**Files:**
- Create: `supabase/migrations/20261231017_public_plans_suggested.sql`
- Create: `supabase/tests/saas/public_plans_suggested_test.sh`
- Modify: `src/stores/planStore.ts:56` (`PlanRow` gets `suggested: boolean`)
- Modify: `src/features/PlatformConsoleView.tsx` (`PlansSection`, around line 905)

**Interfaces:**
- Produces (DB): column `public.plans.suggested boolean NOT NULL DEFAULT false`, at most one true (partial unique index `plans_one_suggested ON plans ((true)) WHERE suggested`). Seeded `UPDATE plans SET suggested = true WHERE code = 'pro'`.
- Produces (DB): `public.platform_set_suggested_plan(p_plan_code text) RETURNS void`, platform admins only (`fn_require_platform_admin()`). `NULL` clears it; a non-subscription or unknown code raises `'Only a subscription plan can be suggested.'`. Logs `fn_platform_log(NULL, 'plan_suggested', {plan})`. Grants: EXECUTE to `authenticated, service_role`, revoked from `PUBLIC, anon`.
- Produces (DB): `get_public_plans()` re-created with the same body as in `20261121001_shop_features.sql` plus top-level `'grace_days', s.grace_days, 'read_only_days', s.read_only_days` and per plan `'suggested', p.suggested`. Check first with `grep -rn "FUNCTION public.get_public_plans" supabase/migrations` that 20261121001 is still the latest definition.

- [ ] **Step 1: Write the failing DB test** `public_plans_suggested_test.sh`, in the style of `create_then_pay_test.sh` (`source "$HERE/../promotions/lib.sh"`, `eq`, `has`, `as`, `sql`; a platform admin user and a plain user). Assertions:
  - `eq "pro is suggested at start" "$(sql "select (select p->>'code' from jsonb_array_elements(get_public_plans()->'plans') p where (p->>'suggested')::boolean)")" "pro"`
  - `eq "grace days are public" "$(sql "select get_public_plans()->>'grace_days' = (select grace_days::text from platform_settings where id)")" "t"`, and the same for `read_only_days`.
  - A plain user calling `platform_set_suggested_plan('starter')` gets an error containing `platform admin` (match whatever `fn_require_platform_admin` raises).
  - Admin sets `'starter'`: exactly one suggested row, and it is starter.
  - Admin sets `'perpetual'`: error `Only a subscription plan can be suggested.`, and starter is still suggested.
  - Admin sets `NULL`: zero suggested rows. Then set `'pro'` back (later suites expect it).
  - `anon` can still run `get_public_plans()`.
  - Last line: `echo "public plans suggested: $PASS passed, $FAIL failed"; [ "$FAIL" -eq 0 ]`.
- [ ] **Step 2: Run it and see it fail.** `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh && C=supabase_db_isms-seedtest bash supabase/tests/saas/public_plans_suggested_test.sh`. Expected: failures on the `suggested` lines (column missing).
- [ ] **Step 3: Write the migration** with the column, index, seed, RPC and `get_public_plans` change from Interfaces. Header comment names this plan file.
- [ ] **Step 4: Run the test again**, after a rebuild. Expected: `0 failed`. Also run `supabase/tests/saas/console_test.sh` (it reads `get_public_plans`) and `bash supabase/tests/permissions/permissions_test.sh`. Both pass.
- [ ] **Step 5: Console switch.** In `PlansSection`, each subscription card gets `<Switch>` (from `src/components/shared/`) labelled "Suggested on the plans page". It is on when `p.suggested`. Turning it on calls `call('platform_set_suggested_plan', { p_plan_code: p.code }, \`${p.name} is now the suggested plan.\`)`; turning it off sends `null` with "No plan is suggested.". Then `reload()`. Add `suggested: boolean` to `PlanRow` and to the select that loads plans, if the select names its columns.
- [ ] **Step 6: Check:** `npx tsc --noEmit -p .`. Expected: no errors.
- [ ] **Step 7: Commit:** `git add` the four files; `git commit -m "feat: the Console picks the suggested plan; public plan data carries it and the late-payment days"`.

### Task 2: Shared plan helpers, tokens and the store screenshots

**Files:**
- Modify: `website/worker/platformLayout.ts`
- Create: `website/scripts/capture-store-shots.sh`
- Create: `website/public/platform/store-desktop.webp`, `website/public/platform/store-phone.webp`
- Test: `src/test/platformPagesTests.ts`

**Interfaces:**
- Produces: `PublicPlan.suggested?: boolean`; `PublicPlans.grace_days?: number`; `PublicPlans.read_only_days?: number` (optional, because the Worker caches older data for 300 s).
- Produces: `cheapestPlan(plans: PublicPlans | null): PublicPlan | null`, the subscription plan with the lowest non-null `monthly_price`.
- Produces: `suggestedPlan(plans: PublicPlans | null): PublicPlan | null`, the subscription plan with `suggested === true`, else null (no fallback).
- Produces: CSS tokens `--ok`, `--no` in both palettes, and `.btn.ghost` (transparent background, 2px `currentColor` border, `--text` colour) in `PLATFORM_CSS`.
- Produces: the two WebP files served at `/platform/store-desktop.webp` (1280x800) and `/platform/store-phone.webp` (390x844).

- [ ] **Step 1: Failing tests** in `platformPagesTests.ts`, new `runTest("Platform plan helpers: cheapest and suggested", ...)`:
  - `eq(cheapestPlan(PLANS)?.code, "starter", ...)`
  - `eq(suggestedPlan({ ...PLANS, plans: PLANS.plans.map((p) => ({ ...p, suggested: p.code === "pro" })) })?.code, "pro", ...)`
  - `eq(suggestedPlan(PLANS), null, "no flag: no suggestion")`
  - `eq(cheapestPlan({ ...PLANS, plans: [] }), null, ...)`
- [ ] **Step 2:** `npm test`. Expected: fails (helpers not exported).
- [ ] **Step 3: Add the helpers and CSS.** Make `planWith` use the same price ordering as `cheapestPlan`. Leave it otherwise unchanged.
- [ ] **Step 4:** `npm test`. Expected: pass.
- [ ] **Step 5: Screenshot script** `capture-store-shots.sh`. It starts `VITE_DEMO_SHOP=1 npm run website:dev` in the background (port 5180, `website/vite.config.ts`) and waits for the port. Then it runs `google-chrome --headless=new --hide-scrollbars --screenshot=<scratch>/d.png --window-size=1280,800 "http://localhost:5180/?demo=food_grocery"` (and 390,844 for the phone). It converts both to WebP at quality 80 with `python3 -c` and Pillow into `website/public/platform/`, then stops the server. Food grocery uses the site's own photos (`website/src/dev/demoStorefront.ts:9`), so no stock photo shows a wrong product.
- [ ] **Step 6: Run it** and open both files. Each should show the Test 1 grocery store with products and prices, each under 250 KB (`ls -l`). If the page was still loading, add `--virtual-time-budget=8000` and run again.
- [ ] **Step 7: Commit** `platformLayout.ts`, the test file, the script and both images: `feat: plan helpers, tick colours and the demo store pictures for denso.co.ke`.

### Task 3: Plan cards, add-on cards and the staircase table (`/plans`)

**Files:**
- Create: `website/worker/planCards.ts`
- Modify: `website/worker/plansPage.ts` (replace `planRow`, `comparisonTable`, the add-ons list and `PLANS_CSS`)
- Test: `src/test/platformPagesTests.ts`

**Interfaces:**
- Consumes: `cheapestPlan`, `suggestedPlan`, `planWith`, `signupLink`, types from Task 2.
- Produces: `planCard(p: PublicPlan, data: PublicPlans, cycle: Cycle, below: PublicPlan | null, compact?: boolean): string`. An `<article class="plan">`, plus `is-suggested` when `p.suggested`. Inside: optional `<p class="tag">Suggested</p>`, `h2`/`h3` name, description, price (`priceLine`, moved here), set-up fee, button (`btn` if suggested, else `btn ghost`; label `Choose {name}`; "Sign-up opens soon." when there's no link). Unless `compact`, then a `<ul class="ticks">` of the current `planRow` lines, each `<li>` starting with the tick SVG (`aria-hidden`). Replace the old line `'Single parts of the app can be added'` with nothing (add-ons get their own section).
- Produces: `planGrid(data: PublicPlans, cycle: Cycle, compact?: boolean): string`, `<div class="plan-grid">` of subscription cards (each card's `below` is the previous subscription), then, only when perpetual plans exist, `<div class="plan-once">` with their cards. Perpetual cards are left out when `compact`.
- Produces: `addonCards(data: PublicPlans, cycle: Cycle): string`. Returns `''` when no module has a price for the cycle. Otherwise: `<h2>` from `addonHeading(data)`, one-line lead "Pay for one part without moving up a plan.", then `<ul class="addon-grid">` of `<li class="addon">` with: name, `ADDON_TEXT[key]` (skip when missing), price (`{money} a month|a year`), and "Included in {planWith}" when `planWith(data, key)` isn't null.
- Produces: `latePaymentText(data: PublicPlans): string`, the late-payment sentence from Step 4 (used by the plans page and the home page's last question).
- Produces: `addonHeading(data: PublicPlans): string`: `"Add one part to any plan"` when every subscription has `addons_allowed`, else `"Add one part to {comma list of plans with addons_allowed}"`.
- Produces: `featureRows(data: PublicPlans): { label: string; cells: (boolean | string)[] }[]` and `featureTable(data: PublicPlans): string`. Columns are the subscription plans by price. Row order:
  1. Base rows, all `true`: "Till, barcode scanning and held sales", "Stock, low-stock alerts and stock counts", "Customers, credit and debts", "Cash, M-Pesa, Airtel Money, card and bank", "Expenses, petty cash and shift reports", "Staff, roles and clock-in", "KRA eTIMS receipts (once you connect eTIMS)".
  2. Each module in `data.modules`, sorted by the index of the cheapest subscription that includes it (none = after all plans), ties in `data.modules` order. Cells `true`/`false`.
  3. Limits as strings: "Branches", "Staff", "Storage" (`{n} MB`, or `{n/1024} GB` when divisible by 1024), "AI questions a day" (`0` gives `false`).

  In the table, `true` renders `<td class="yes">` with the tick SVG and `<span class="vh">Included</span>`; `false` renders `<td class="no">` with the cross SVG and `<span class="vh">Not included</span>`; strings render as text. `.yes svg{color:var(--ok)}`, `.no svg{color:var(--no)}`, `.vh` visually hidden. The table sits in `.tablewrap` (`overflow-x:auto`) with a sticky first column on narrow screens.
- Produces: `ADDON_TEXT: Record<string, string>`. Before keeping each line, check it against the screen named in brackets. Drop any line you can't confirm.
  - `buying`: "Suppliers, purchase orders and stock received at cost." (`src/features/` suppliers/buying screen)
  - `stock_report`: "A daily and monthly stock report for the owner." (`20261130003`)
  - `transfers`: "Send stock between branches at cost." (`branch-stock-transfers`)
  - `deliveries`: "Give orders to riders and track what each is owed." (`20261130004`)
  - `promotions`: "Promo codes, referrals and loyalty points."
  - `regular_orders`: "Fixed weekly orders for regular customers."
  - `production`: "Recipes and batches that turn ingredients into stock." (`ProductionBOMView.tsx`)
  - `quotes`: "Quotes and orders that turn into sales."
  - `messaging`: "Send SMS or email to groups of customers."
  - `online_store`: "Your own website with your products, prices and online orders."
  - `accounting`: "The books screen: ledgers, profit and loss, balance sheet."
  - `ai`: "Ask questions about your sales and stock in plain words."
  - `own_domain`: "Use your own web address, such as yourshop.co.ke."
  - `own_branch_name`: "Show a branch under its own name."

**CSS (new `PLAN_CSS` exported from `planCards.ts`, used by both pages):**
- `.plan-grid`: one column, 3 columns at `min-width:60rem`, gap 20px, `align-items:stretch`.
- `.plan`: 1px `--line` border, radius 12px, padding 28px, flex column. The button sits at the bottom (`margin-top:auto` on a wrapper) so buttons line up.
- `.plan.is-suggested`: 2px `--text` border and a 6px `--band` strip on top (`box-shadow: inset 0 6px 0 var(--band)` with padding-top adjusted). `.tag` has a `--band` background, ink text, 13px, 700 weight, radius 999px, sentence case.
- `.plan-once`: `margin-top:20px`. Its card is full width and, at 60rem, a 2-column grid: price and button on the left, ticks on the right.
- `.ticks li`: grid `1.25rem 1fr`, tick SVG in `--ok`.
- `.addon-grid`: `repeat(auto-fit,minmax(15rem,1fr))`, gap 16px. `.addon` has a 1px border, radius 12px, padding 20px; the price is 800 weight.

- [ ] **Step 1: Failing tests.** Replace the plans test with `runTest("Platform plans page: cards, suggested plan, add-ons, staircase table", ...)`. The fixture `P2` is `PLANS` with `suggested: code === "pro"`, `addons_allowed: true` everywhere, modules `starter: []`, `pro: ["deliveries"]`, `pro_plus: ["deliveries","online_store"]`, `data.modules` = `online_store`, `deliveries`, `own_branch_name` (that order, all addable, monthly prices 1000 / 600 / null), plus one perpetual plan `{code:"lifetime", kind:"perpetual", one_time_price: 90000, ...}`. Assertions:
  - `(html.match(/class="plan[ "]/g) ?? []).length === 4`
  - exactly one `is-suggested`, and it contains `Choose Pro`; exactly one `class="tag"` with `Suggested`
  - `html.indexOf('class="plan-once"') > html.lastIndexOf('Choose Pro Plus')` and it comes before `Add one part`
  - `html.includes("Add one part to any plan")` and `!html.includes("Pro and up")` and `!/only on Pro/i.test(html)`
  - add-on cards: 2 (`own_branch_name` has no price), and the online store card says `Included in Pro Plus`
  - `featureRows(P2).map(r => r.label)` begins with the 7 base rows, then `Deliveries and riders` (from Pro) before `Online store` (from Pro Plus), and `Branches` comes after every module row
  - every base row has `cells` all `true`; the deliveries row is `[false, true, true]`
  - the `Own branch name` row (no plan includes it) is the last module row, with `[false, false, false]`
  - the HTML has `class="yes"` and `class="no"` cells and the hidden texts `Included` / `Not included`
  - none suggested: `plansPageHtml({ ...P2, plans: P2.plans.map(p => ({ ...p, suggested: false })) }, ...)` has no `is-suggested`, and the number of `class="btn ghost"` equals the number of plans that have a sign-up link
  - no perpetual: no `plan-once` in the HTML
  - keep the old checks for the yearly switch, no app address and escaping
- [ ] **Step 2:** `npm test`. Expected: the new test fails.
- [ ] **Step 3: Write `planCards.ts`** and rewire `plansPage.ts`. Intro lead: "Every plan has the till, stock, customers, payments and staff, with M-Pesa and KRA eTIMS ready. Bigger plans add branches, staff and more parts of the app." Sections in order: plan grid, `addonCards`, `<h2>Everything, plan by plan</h2>` + `featureTable`, the shop website notes (keep, wording unchanged), "Before you pay".
- [ ] **Step 4: "Before you pay" late-payment line** from data: when `grace_days` and `read_only_days` are numbers, "If a payment is late, the app keeps working for {grace} days, then is read-only for {ro} more days, and is switched off after that until it is paid." Otherwise keep today's sentence. Confirm the order (grace, then read-only, then suspended) in the latest `fn_tenant_plan` (`grep -rn "FUNCTION public.fn_tenant_plan" supabase/migrations`).
- [ ] **Step 5:** `npm test` and `npm run website:lint`. Expected: pass, no type errors.
- [ ] **Step 6: Look at it.** Render `plansPageHtml` with the fixture to a scratch HTML file (`npx tsx -e`) and screenshot it with headless Chrome at 1280 and 390 wide, in light and dark (`--force-dark-mode`). Check: 3 columns at 1280, the perpetual card straight below, buttons lined up, ticks green and crosses red in the table, no sideways scroll on the page at 390.
- [ ] **Step 7: Commit** `planCards.ts`, `plansPage.ts`, the test: `feat: plans as bordered cards with the suggested plan, add-on cards for any plan, tick-and-cross table`.

### Task 4: Home page: price-led hero, restaurant receipt, store first, a day with Denso, new questions

**Files:**
- Create: `website/worker/homePictures.ts` (`receipt()`, `storePicture()` and their CSS, moved out of `homePage.ts`)
- Modify: `website/worker/homePage.ts`
- Test: `src/test/platformPagesTests.ts`

**Interfaces:**
- Consumes: `planGrid(data, 'monthly', true)` and `PLAN_CSS` from Task 3; `cheapestPlan`, `planWith`, `trialHref`, `trialLabel` from Task 2; the screenshots from Task 2.
- Produces: `receipt(): string` (restaurant), `storePicture(site: PlatformSite | null): string`, `PICTURE_CSS: string`.

**Copy and content (use as written; drop any sentence whose proof file says otherwise):**
- `<title>`: `${name}: till, stock, books and an online shop for Kenyan businesses`.
- Hero H1: "Sell at the counter and online. The books keep themselves."
- Hero lead: "{name} gives your business a till, stock records, money records and its own website. It runs on Android, Windows, Linux and in any browser." If `cheapestPlan` has a monthly price, add a second paragraph `.from`: "Plans from {money} a month." (Never written as a fixed number.)
- Buttons: `trialLabel` button, then link "See plans and prices" (`/plans`). Fine print when the trial is on: "{days} days free with every part of the app switched on. You pay nothing during the trial." (The trial plan holds every module: `20261121001_shop_features.sql` trial row.)
- Receipt (`receipt()`): shop "Mama Ciku's Kitchen", line 2 "Zimmerman, Nairobi". Lines: `Beef pilau` 1 x 350, `Chapati` 4 x 30, `Chicken stew` 1 x 400, `Chai` 2 x 50. Total from the lines (970). Meta: `TXN-6A41C09E` / `Fri 13:05`, `M-Pesa` / `SKL4H2X9QP`, `Served by` / `Otieno`. No points line (delete `POINTS_PER_KSH`). Caption: "This sale has already updated the stock count and posted the money to the books." Proof: a sale writes stock movements and `acc_post_source` (`process_sale` in the migrations).
- Store section, straight after the hero (`<section class="site">`, `aria-labelledby="site"`). H2: "Your shop, open online". Body:
  - "Every product and price in the till shows on your own website{ at `yourshop.{domain}` when `site.domain`}. Customers pay by M-Pesa prompt or card, and the order arrives in the app." Proof: `website/src/api.ts:855-863` (`startPayment`, card checkout), `src/features/OnlineStoreView.tsx`.
  - "Stock is held for a customer while they pay, so two people can't buy the last one." Proof: `20261218001_website_stock_hold.sql`. Drop the sentence if the hold isn't on the order path.
  - "It comes ready for groceries, restaurants, salons, fashion, pharmacies, hardware and more, and you can change the look in the app." Proof: industries in `website/src/dev/demoStorefront.ts:6`, `website/src/engine/presets.ts`.
  - Price line from data: when `planWith(plans,'online_store')` is set, "Included in {plan}." If the `online_store` module has a monthly add-on price and every subscription has `addons_allowed`, add " Any other plan can add it for {money} a month." When `own_domain` is offered: "Your own address, such as yourshop.co.ke, is included in {planWith own_domain}{, or added to any plan for {money} a month}."
  - Link "See shops already online" (`/shops`) when `site.directory`.
  - The section always shows. Its price line is left out when no plan has `online_store` and the add-on has no price.
- `storePicture(site)`: `<figure class="store-pic">`. A laptop-style frame: a top bar with three dots and the address text `wanjiru.{domain}` only when `site.domain` is set. Inside it `<img src="/platform/store-desktop.webp" width="1280" height="800" alt="An example shop website: Test 1 Groceries with products, prices and a cart" loading="lazy">`. A phone frame overlaps the bottom right with `/platform/store-phone.webp` (`width="390" height="844"`, `alt=""`, `aria-hidden="true"`). Below 48rem the phone frame is hidden. Caption: "An example shop website made with {name}."
- Day section: H2 "A day with {name}". Lead: "What the app does on its own, from opening time to month end." Keep the 6 `dt`s (Opening, At the counter, When the internet drops, Deliveries, Closing, Month end) and today's texts, with one change: Month end becomes "Profit, spending and what customers owe come straight from the sales, payments and expenses, which are also posted to double-entry books as they happen. Nobody types them in twice."
- Plans section: H2 "Plans". Lead: "Every plan has the till, stock, customers, payments and staff. Choose by size, and add single parts when you need them." Then `planGrid(plans, 'monthly', true)` and the link "Compare everything each plan includes" (`/plans`).
- Questions (H2 "Questions owners ask"). Seven, also in FAQPage JSON-LD. Check each answer against the proof file before keeping it:
  1. "How much does it cost, and can I try it first?" Answer: "Plans start at {cheapest money} a month{, or {yearly} a year}. {Trial on: You can try every part of the app free for {days} days and pay nothing during the trial. | Trial off: Choose a plan on the plans page.}" Data only.
  2. "What kind of business is it for?" Answer: "Shops, mini-marts, restaurants, salons, pharmacies, hardware stores and other businesses that sell over a counter, from one branch up to {max branches of the biggest subscription} branches."
  3. "Which payments does it take?" Answer: "Cash, M-Pesa, Airtel Money, card and bank, and you can switch off any you don't use. M-Pesa and Airtel Money sales need the transaction code, so each payment can be matched to the statement. Regular customers can buy on credit and pay later." Proof: `money-first-payment-code` migration `20261217001`.
  4. "Does it work without internet, and on which devices?" Answer: "Cash and mobile money sales are kept on the device and sent when the connection is back; credit sales wait for it. It runs on Android phones and tablets, Windows and Linux computers and any web browser, and prints to Bluetooth and network receipt printers."
  5. "Can it send receipts to KRA?" Keep today's answer.
  6. "Who can see my records?" Answer: "Only your business. Each staff member sees only what their role allows, and the database enforces this as well as the app." (Same claim as today.)
  7. "What happens if I stop paying?" Answer: `latePaymentText(data)` from Task 3, then "Moving to a smaller plan never deletes your records."
- Section order in `<main>`: hero band, store, day, plans, questions.

- [ ] **Step 1: Failing tests.** Replace the home test with `runTest("Platform home page: price, store first, a day with Denso, questions", ...)`, using `P2` from Task 3 with `grace_days: 7, read_only_days: 30`:
  - `html.includes("Plans from KSh 3,000.00 a month")` (use the actual `formatPrice` output; check it once)
  - order: `indexOf("Try it free for 14 days") < indexOf("Your shop, open online") < indexOf("A day with Denso") < indexOf('id="plans"') < indexOf("Questions owners ask")`
  - the receipt has `Mama Ciku's Kitchen` (escaped as it renders) and `Zimmerman, Nairobi`, the total `KSh 970.00`, and no `Points earned`
  - `html.includes('/platform/store-desktop.webp')` and `html.includes("wanjiru.denso.co.ke")`; with `site.domain: null`, neither `wanjiru.` nor `null` appears in the store section
  - store price line: `Included in Pro Plus` and `Any other plan can add it for KSh 1,000.00 a month`; with the online store's add-on price null, the "Any other plan" sentence is gone
  - `(html.match(/<dt>/g) ?? []).length === 6`; `(html.match(/<details/g) ?? []).length === 7`; FAQPage JSON-LD holds 7 questions
  - the late-payment answer has `7 days` and `30 more days`
  - 3 compact plan cards, with no `plan-once` block and no `class="ticks"`
  - keep: canonical, no trial/no app address gives "Choose a plan" and no `?plan=`
- [ ] **Step 2:** `npm test`. Expected: the home test fails.
- [ ] **Step 3: Build `homePictures.ts`, rewrite `homePage.ts`.** `HOME_CSS` keeps the band, receipt, day and FAQ rules. It drops `.prices`, adds `.site` with a 2-column grid at 56rem (text left, picture right, picture first on mobile), and pulls in `PLAN_CSS` and `PICTURE_CSS`. Remove `needs()` if `cheapestPlan` replaces it.
- [ ] **Step 4:** `npm test`, `npm run website:lint`. Expected: pass.
- [ ] **Step 5: Look at it.** Same scratch render and screenshots as Task 3 Step 6, for `/`, at 1280 and 390, light and dark. Check: the receipt and the store picture don't overflow at 390, the phone frame is hidden at 390, and the H1 stays on 2-3 lines at 1280.
- [ ] **Step 6: Humanizer pass.** Read every visible sentence on both pages (render to text with `sed 's/<[^>]*>//g'`). Remove em dashes, "not X but Y", triads made for rhythm and sales words. Fix the copy in the source, then rerun `npm test`.
- [ ] **Step 7: Commit** `homePictures.ts`, `homePage.ts`, the test: `feat: denso.co.ke home leads with price, the shop website and books that keep themselves`.

### Task 5: Worker check end to end

**Files:** none new (fixes only).

- [ ] **Step 1:** `npm run website:build`. Expected: success, and `website/dist` (or the build's output folder) holds `platform/store-desktop.webp`.
- [ ] **Step 2:** `npx tsc --noEmit -p .`, `npm test`, `npm run website:lint`. All pass.
- [ ] **Step 3:** Check that the platform CSP in `website/public/_headers` (or the Worker's headers) allows `img-src 'self'` for the new images. If it doesn't, add it and commit `fix: platform pages may show their own pictures`.

### Task 6: Documents and the To finish list

**Files:**
- Modify: `documentation/current/03-administration-guide.md` (Plans and prices row, line ~302)
- Modify: `documentation/current/04-technical-documentation.md` (where `get_public_plans` / platform pages are described; find with `grep -n "get_public_plans\|plansPage\|homePage\|denso.co.ke" documentation/current/04-technical-documentation.md`)
- Modify: `documentation/public/*.md`, only where they describe plans or add-ons (find with `grep -rni "add-on\|addon\|Pro plan\|plans page" documentation/public`)
- Regenerate: `python3 documentation/tools/generate_reference.py` (new server function `platform_set_suggested_plan`)
- Modify: `docs/TO_FINISH.md` (new section at the top)

- [ ] **Step 1:** Administration Guide: add to the Plans and prices row: "A switch on each plan marks the one the plans page suggests; at most one, and none is allowed (migration `20261231017`, not in a release yet)." Technical Documentation: `get_public_plans` now returns `suggested`, `grace_days`, `read_only_days`; the platform pages share `website/worker/planCards.ts`. Public docs: fix any sentence that limits add-ons to Pro. Update the version line and date (2026-12-08) at the top of each edited document.
- [ ] **Step 2:** Run `python3 documentation/tools/generate_reference.py`, `python3 documentation/tools/build_current_pdf.py` and `python3 documentation/tools/build_public_pdf.py`. Expected: each finishes with no error, and `git status` shows the matching PDFs changed.
- [ ] **Step 3:** Add to the top of `docs/TO_FINISH.md` a section "denso.co.ke home and plans pages (2026-12-08)": a 3-line summary, then numbered steps:
  1. Ship to test through the release pipeline (the same way v1.19.0 went: CI applies `20261231017` and deploys the website to test). Then on the test site's `/plans`, Pro should have the dark border and "Suggested".
  2. **You:** in the test Console → Plans and prices, turn "Suggested on the plans page" on for Starter. Within 5 minutes (the Worker cache), `/plans` should mark Starter instead.
  3. On the test home page at phone width, check the store picture, the restaurant receipt and the 7 questions.
  4. Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh` with `SUPABASE_ACCESS_TOKEN` = `NEW_SUPABASE_ACCESS_TOKEN`. It should report no problems.
- [ ] **Step 4: Commit** the docs, PDFs, generated reference and `docs/TO_FINISH.md` (it already holds unrelated ticked steps from v1.19.0; commit them with it): `docs: suggested plan, plan cards and the new home page`.

## Not in this plan

- The in-app plan chooser (`src/components/plan/PlanChooser.tsx`) doesn't mark the suggested plan. It could later read the same `plans.suggested` column.
- No new screenshots of a restaurant website. The picture is the grocery demo only.
