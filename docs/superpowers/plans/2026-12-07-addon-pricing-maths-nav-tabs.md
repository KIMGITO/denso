# Add-on pricing maths and desktop group tabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any paid plan can buy any module as an add-on, priced by percentage with a proof screen for admins, and desktop navigation uses group tabs plus Recent like the phone More page.

**Architecture:** One pure TS maths module (`src/utils/addonPricing.ts`) is mirrored by SQL (`fn_addon_reprice`, `fn_pricing_check`) and both are pinned to the same fixture numbers. Percentages live on `plan_modules`; SQL writes the derived prices into the existing `addon_monthly_price` / `addon_annual_price` columns so billing keeps one source. Desktop nav reuses `src/utils/navGroups.ts`.

**Tech Stack:** React + TypeScript (Vite), Supabase Postgres migrations, `tsx src/test/runTests.ts`, bash DB tests in `supabase/tests/`.

**Spec:** `docs/superpowers/specs/2026-12-07-addon-pricing-maths-nav-tabs-design.md`

## Global Constraints

- Money always 2 decimals: use `roundMoney` / `formatMoney` from `src/utils/money.ts`, never `toFixed`/`Math.round` on amounts. Money columns `numeric(14,2)`; percentage column `numeric(5,2)` with `CHECK (addon_pct BETWEEN 0 AND 100)`.
- Add-on monthly price = `addon_pct` % of the monthly price of the module's base plan; annual = `addon_pct` % of that plan's annual price.
- Upgrade check, for every plan pair A cheaper than B (monthly price): each extra module of B (in B, not in A) costs less than B - A, and A + all extras >= B x (1 + margin), default margin 10%.
- Breach blocks saving unless an override reason is given (audit logged via `fn_platform_log`).
- Trial stays "everything included", no add-ons. Existing subscriptions keep their add-ons.
- Permission checks in SQL use `public.fn_require_platform_admin()`. New functions: `REVOKE ALL ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated, service_role`.
- Components: `NumberInput`, `Segmented`, `Switch`, `SearchableDropdown`; no raw `<select>`/number inputs.
- Next migration number: `20261231011`. Do not push to live; finish with a numbered To finish list in `docs/TO_FINISH.md` and the reply.
- Commit messages end with: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` (no other attribution).

## Review Focus

1. Plan price edited after percentages are set: add-on prices must follow (test in Task 2).
2. A subscription holds an add-on that its plan already includes: never charged twice (Task 2 rate test).
3. Percentage out of range, empty or negative: rejected, nothing saved (Tasks 1, 2, 4).
4. Only one plan, or the top plan (nothing above): check returns no breaches, screen shows "nothing to compare" (Task 1).
5. Person who can reach a single screen group on desktop: no tab strip, no crash with zero screens (Task 5).

---

### Task 1: Pricing maths module

**Files:**
- Create: `src/utils/addonPricing.ts`
- Create: `src/test/addonPricingTests.ts`
- Modify: `src/test/runTests.ts` (import near line 93, call `runAddonPricingTests(runTest);` near line 130)

**Interfaces:**
- Produces:
  - `interface PricingPlan { code: string; monthly: number; annual: number; modules: string[] }`
  - `interface PricingModule { key: string; pct: number | null; basePlan: string }`
  - `addonPrice(plan: PricingPlan, pct: number): { monthly: number; annual: number }`
  - `interface PairCheck { from: string; to: string; gap: number; extras: { key: string; monthly: number }[]; extrasTotal: number; maxExtra: number; breakEven: number | null; singleOk: boolean; lotOk: boolean }`
  - `checkUpgrade(plans: PricingPlan[], modules: PricingModule[], margin?: number): PairCheck[]` (margin default `0.1`; one row per pair A cheaper than B; plans sorted by monthly)
  - `isBreach(rows: PairCheck[]): boolean`

- [ ] **Step 1: Write failing tests** in `addonPricingTests.ts` (`runAddonPricingTests(runTest)`, same `eq`/`ok` helpers as `navGroupTests.ts`). Fixture: Starter 3000/30000 [], Pro 6000/60000 [`buying`,`stock_report`], Pro Plus 12000/120000 [`buying`,`stock_report`,`accounting`,`ai`]; modules: buying 10% base pro, stock_report 10% base pro, accounting 35% base pro_plus, ai 35% base pro_plus. Assertions:
  - `addonPrice(pro, 10)` equals `{ monthly: 600, annual: 6000 }`; `addonPrice(proPlus, 35)` equals `{ monthly: 4200, annual: 42000 }`; `addonPrice(pro, 33.33)` monthly `1999.80` (2dp rounding).
  - `checkUpgrade` returns 3 rows (S>P, S>PP, P>PP); S>P: gap 3000, extrasTotal 1200, `lotOk` false (3000+1200 < 6600), `singleOk` true, `breakEven` null (all extras cannot cover the gap); P>PP: gap 6000, extras accounting and ai at 4200, `breakEven` 2, both ok.
  - Margin 0 flips S>P `lotOk` per its own arithmetic; a module with `pct: null` is ignored; one plan or empty list returns `[]`; `isBreach` true when any row has `singleOk` or `lotOk` false.
  - `addonPrice(pro, -5)` and `addonPrice(pro, NaN)` throw `Error("Percentage must be between 0 and 100")`.
- [ ] **Step 2: Run** `npm test 2>&1 | tail -20`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `addonPricing.ts` per the signatures. `breakEven` = smallest k where the k cheapest extras sum to >= gap, else `null`. Money via `roundMoney`.
- [ ] **Step 4: Run** `npm test 2>&1 | tail -20`. Expected: all pass.
- [ ] **Step 5: Commit** `git add src/utils/addonPricing.ts src/test/addonPricingTests.ts src/test/runTests.ts && git commit -m "feat: add-on percentage pricing maths with upgrade check"`

### Task 2: Database change and DB test

**Files:**
- Create: `supabase/migrations/20261231011_addon_percent_pricing.sql`
- Create: `supabase/tests/saas/addon_pricing_test.sh` (copy the harness style of the existing scripts in `supabase/tests/saas/`)

**Interfaces:**
- Consumes: `fn_require_platform_admin()`, `fn_platform_log(tenant, action, jsonb)`, `fn_platform_rate`, `platform_set_addons`, `platform_change_plan`, `platform_update_plan_prices`, `platform_update_addon_prices` (all existing).
- Produces:
  - Columns `plan_modules.addon_pct numeric(5,2)`, `plan_modules.included_from text` (plan code).
  - `fn_addon_reprice() returns void` (rewrites `addon_monthly_price`/`addon_annual_price` from pct and base plan).
  - `fn_pricing_check(p_margin numeric DEFAULT 0.1) returns jsonb` (array of rows with the same fields as `PairCheck`, snake_case).
  - `platform_set_addon_pct(p_module text, p_pct numeric, p_override_reason text DEFAULT NULL) returns jsonb` (the check result after saving).

- [ ] **Step 1: Write the DB test** with fixture plans/modules above: asserts reprice gives Pro-based `600.00`/`6000.00`; changing `platform_update_plan_prices` for Pro to 7000 makes buying `700.00`; `fn_platform_rate` for a Pro subscription holding `buying` in `addons` adds 0 (already included) but adds `4200.00` for `accounting`; `platform_set_addons` accepts any module on starter, pro and pro_plus and still rejects on `trial`; `platform_set_addon_pct('buying', 101)` and `-1` raise; a breaching pct raises without reason and saves with a reason (one `fn_platform_log` row); `fn_pricing_check()` equals the Task 1 fixture numbers (S>P `lot_ok` false, P>PP `break_even` 2); a non-admin call is refused.
- [ ] **Step 2: Run it against the test DB** (see header of the sibling script for the `C=` container variable). Expected: FAIL (functions missing).
- [ ] **Step 3: Write the migration:**
  - add the two columns; `CHECK (addon_pct BETWEEN 0 AND 100)`; backfill `included_from` = cheapest subscription plan (by `monthly_price`) whose `modules` contains the key, else the most expensive subscription plan; backfill `addon_pct` from today's `addon_monthly_price` / base monthly price (rounded to 2 dp) where a price exists, else seed 10 for growth and 35 for advanced, `own_branch_name` 15.
  - `UPDATE plans SET addons_allowed = true WHERE kind = 'subscription'` and `UPDATE plan_modules SET addable = true`.
  - `CREATE OR REPLACE` `platform_set_addons` and `platform_change_plan` without the `addons_allowed` / `addable` gates (trial still refused); `fn_platform_rate` sums only add-ons not already in the plan's `modules`.
  - `fn_addon_reprice`, called at the end of the migration and from `platform_update_plan_prices`; `fn_pricing_check` (SQL mirror of `checkUpgrade`, plans of kind `subscription`); `platform_set_addon_pct` (admin only, range check, check result, override reason required on breach, logs `addon_pct`, calls reprice).
  - `platform_update_addon_prices` now raises "Prices come from the percentage" (keeps old app builds from silently breaking the rule).
  - Grants as in Global Constraints.
- [ ] **Step 4: Run** the DB test again plus `supabase/tests/permissions/permissions_test.sh`. Expected: PASS, and no table-grant failures.
- [ ] **Step 5: Commit** `git add supabase && git commit -m "feat: add-ons on any plan, priced by percentage of the including plan"`

### Task 3: Stop the app gating add-ons by plan

**Files:**
- Modify: `src/stores/planStore.ts:42-66` (add `addon_pct: number | null; included_from: string | null` to the module type; keep `addons_allowed` for old data)
- Modify: `src/components/plan/PlanChooser.tsx:203-214,290,303`
- Modify: `src/components/plan/PlanUsageCard.tsx:221-239`
- Modify: `src/components/support/ModulesSupportCard.tsx:12,27,71`
- Modify: `src/features/PlatformConsoleView.tsx:416,511,568-571`
- Test: `src/test/runTests.ts` fixtures near line 1976 (set `addons_allowed: true` on starter) plus new assertions in `addonPricingTests.ts`

**Interfaces:**
- Consumes: `PlanModule.addon_monthly_price`.
- Produces: `export function addableModules(plan: { kind: string; modules: string[] }, modules: PlanModule[]): PlanModule[]` in `src/utils/addonPricing.ts` (empty for trial; otherwise modules with a price not already in `plan.modules`).

- [ ] **Step 1: Write failing tests** for `addableModules`: Starter gets all priced modules, Pro excludes its own, trial gets `[]`, a module with `addon_monthly_price: null` is left out.
- [ ] **Step 2: Run** `npm test 2>&1 | tail`. Expected: FAIL.
- [ ] **Step 3: Implement** `addableModules` and replace every `addons_allowed` / `m.addable` use in the four files with it; button text "Change add-ons" shows on any subscription plan the company is on.
- [ ] **Step 4: Run** `npm test 2>&1 | tail && npx tsc --noEmit && npm run build 2>&1 | tail`. Expected: pass, no type errors.
- [ ] **Step 5: Commit** `git commit -am "feat: every paid plan can pick add-ons in the app"`

### Task 4: Pricing maths screen

**Files:**
- Create: `src/features/console/ConsolePricingMaths.tsx`
- Modify: `src/features/PlatformConsoleView.tsx:~900-985` (replace the "Add-on prices" tab with `<ConsolePricingMaths />`; delete `addonEdit`/`saveAddon`)

**Interfaces:**
- Consumes: `checkUpgrade`, `addonPrice`, `isBreach`, `PairCheck`, `PricingPlan`, `PricingModule` (Task 1); RPC `platform_set_addon_pct` (Task 2); `formatMoney`.
- Produces: `export default function ConsolePricingMaths(): JSX.Element`.

- [ ] **Step 1: Build the screen:** loads `plans` and `plan_modules` the way the plans tab does; a table of modules (name, base plan label, `NumberInput` percentage with min 0 max 100 and `decimals` 2, live monthly and yearly price via `addonPrice`); below it one card per plan pair from `checkUpgrade` showing gap, break-even count ("Upgrading wins after N add-ons") and red/green marks for the two rules; a margin `NumberInput` (default 10); breach banner. Save per module uses `ConfirmButton`; when a breach exists the confirm also asks for a reason (`Input`) and sends it as `p_override_reason`.
- [ ] **Step 2: Verify in the browser:** `npm run dev` (test DB), open Console, Pricing maths: set Accounting to 90% and confirm the red banner and that saving without a reason is refused; reset to 35%, saved prices match the table. Report what you saw; if you cannot open a browser, say so.
- [ ] **Step 3: Run** `npx tsc --noEmit && npm run build 2>&1 | tail`. Expected: clean.
- [ ] **Step 4: Commit** `git add src && git commit -m "feat: admin Pricing maths screen"`

### Task 5: Desktop group tabs and Recent

**Files:**
- Create: `src/app/DesktopGroupTabs.tsx`, `src/app/useRecentScreens.ts`, `src/app/screenIcons.ts`
- Modify: `src/utils/navGroups.ts` (add `screensInGroup`), `src/app/Sidebar.tsx` (remove folding group list, keep brand/Home/Recent/tour/theme), `src/App.tsx:~390` (render tabs in the main column on `md` and up)
- Test: `src/test/navGroupTests.ts`

**Interfaces:**
- Consumes: `groupsFor`, `pickGroup`, `pushRecent`, `groupOf`, `canOpenScreen`, `SCREEN_BY_ID`, `useNavPendingCounts`.
- Produces: `screensInGroup(ids: string[], group: ScreenGroup): string[]` (keeps `screenOrder`); `useRecentScreens(activeTab: string, role): ScreenId[]`; `screenIcons: Record<string, LucideIcon>` moved out of `Sidebar.tsx`.

- [ ] **Step 1: Failing tests** in `navGroupTests.ts`: `screensInGroup(["customers","inventory","pos"], "Stock")` is `["inventory"]`; result keeps menu order; an unknown group gives `[]`; zero screens gives no groups.
- [ ] **Step 2: Run** `npm test 2>&1 | tail`. Expected: FAIL.
- [ ] **Step 3: Implement** `screensInGroup`, extract the icon map and the Recent state (storage key `isms.nav.recent` unchanged, try/catch kept) into the two new files, then `DesktopGroupTabs`: top strip of group tabs for groups the person can reach (hidden when only one group, as on the phone), the open group's screens as pills beneath (with `CountBadge`), the open group follows the active screen, and a Recent row of up to 4. Slim the Sidebar accordingly; G+letter shortcuts and `?` help keep working.
- [ ] **Step 4: Verify in the browser** at desktop width: tabs switch groups, opening a screen from search moves the tab, Recent updates, narrow window still shows the phone nav. Then `npm test 2>&1 | tail && npx tsc --noEmit && npm run build 2>&1 | tail`.
- [ ] **Step 5: Commit** `git add src && git commit -m "feat: desktop screens grouped under top tabs with Recent"`

### Task 6: Docs, To finish list, full check

**Files:**
- Modify: `docs/TO_FINISH.md` (new item at the top), `documentation/current/` Administration Guide section on plans (add-ons and Pricing maths), nav note in the User Guide

- [ ] **Step 1: Add the To finish item** (steps in order): `npx supabase db push` on test then `bash scripts/check-live-grants.sh`; run `supabase/tests/saas/addon_pricing_test.sh`; **You:** open Console > Pricing maths on Denso Test, confirm the numbers and tune percentages until no pair is red; **You:** check the desktop tabs on Denso Test; then `npm run promote` for live.
- [ ] **Step 2: Edit the two guides**, then run `python3 documentation/tools/generate_reference.py`.
- [ ] **Step 3: Run everything:** `npm test 2>&1 | tail && npx tsc --noEmit && npm run build 2>&1 | tail`. Expected: all pass.
- [ ] **Step 4: Commit** `git add docs documentation && git commit -m "docs: add-on pricing maths and desktop tabs, to-finish steps"`
