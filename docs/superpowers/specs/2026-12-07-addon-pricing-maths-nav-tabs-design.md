# Add-ons on any plan, percentage pricing, maths screen, desktop group tabs

Date: 2026-12-07. Status: awaiting owner approval.

## Intent
- Any paid plan (Starter, Pro, Pro Plus) can buy any module as an add-on. No plan is locked out.
- Add-on prices come from percentages, not typed amounts, so the price list stays consistent and
  nudges customers to a higher plan.
- Admins get a Pricing maths screen to set the percentages and see proof the incentive holds.
- Desktop navigation looks like the phone More page: group tabs across the top, the open group's
  screens below, and a Recent row.

## Goals
1. Drop the `plans.addons_allowed` gate and the `plan_modules.addable` gate (trial stays "everything included").
2. Each module has `included_from` (cheapest plan that bundles it; none for stand-alone modules like own branch name) and `addon_pct`.
3. Add-on monthly price = `addon_pct` % of the monthly price of `included_from` plan, rounded with roundMoney to 2dp.
   Annual price = monthly add-on x (that plan's annual / monthly ratio), so the annual discount is kept.
4. Prices are written into the existing `addon_monthly_price` / `addon_annual_price` columns by one function, so
   `fn_platform_rate`, invoices, console and books keep reading a single source (money rule 2).
5. The maths screen proves, for every pair of plans A < B:
   - **Single add-on is cheaper than upgrading:** each module B has and A lacks costs less than (price B - price A).
   - **Buying the lot costs more than upgrading:** price A + sum of add-ons for all of B's extra modules > price B,
     by at least a safety margin (default 10%).
   - It shows the break-even count (how many add-ons before upgrading wins) per plan pair, and flags any breach in red.
   - Saving is blocked while a breach exists, unless the admin ticks an override with a reason (audit logged).
6. Desktop: top tab bar of the groups the person can reach, open group's screens beneath, Recent (last 4) row,
   same helpers (`groupsFor`, `pickGroup`, `pushRecent`) as the phone so both agree.

## Non-goals
- No change to what each plan includes, or to plan prices.
- No per-customer negotiated add-on prices (agreed price on a subscription still overrides, as today).
- No change to the phone More page.

## Anti-goals
- A price that can drift from the percentage (no hand-typed add-on amounts surviving next to the rule).
- A plan set where adding modules is cheaper than upgrading and nobody notices.

## Constraints
- Money: 2dp, `roundMoney`/`formatMoney`; new migration, numeric(14,2); percentages numeric(5,2), exempt as rates.
- Permissions: the screen uses a platform-admin permission enforced in the DB function (`has_permission`), plus GRANTs.
- Components: `NumberInput`, `Segmented`, `SearchableDropdown`, `Switch`; no raw `<select>`.
- Finishing rule: unfinished steps go in `docs/TO_FINISH.md` and the reply.
- Existing subscriptions keep their current add-ons; migration recomputes prices from percentages seeded so today's
  prices are reproduced as closely as possible, and lists any price that changes.

## Approaches considered
- **A. % of the plan that includes the module (chosen by owner).** Fair and explainable; one fixed price per module on every plan;
  maths check is a few lines. Trade-off: the nudge depends on the percentages chosen, hence the proof screen.
- B. % of the customer's current plan. Same module costs more on bigger plans; feels unfair. Rejected.
- C. Share of top-plan price. Fair, but weaker control of the upgrade push. Rejected.
- D. Escalating per add-on. Strongest push, hardest to explain. Rejected.
- Navigation: top group tabs + Recent chosen by owner ("make it look like the normal app").

## Design
- Migration: `plan_modules` add `included_from text REFERENCES plans(code)`, `addon_pct numeric(5,2)`; drop gates in
  `platform_set_addons`, `platform_change_plan` and request checks; new `fn_addon_reprice()` and
  `fn_pricing_check()` (returns the pair-by-pair proof as jsonb); `platform_set_addon_pricing(...)` saves pct and reprices.
- App: new Console tab "Pricing maths" (platform admins): table of modules with percentage boxes, live price columns,
  proof panel per plan pair, breach banner. PlanChooser/PlanUsageCard/PlatformConsoleView stop checking `addons_allowed`;
  a module already in the plan is shown as included, not buyable.
- Nav: `Sidebar.tsx` swapped to a slim rail + `DesktopGroupTabs` (new) under the top bar, reusing `navGroups.ts`.
- Tests: pure maths function in TS mirrored by SQL; unit tests for breach detection, rounding, annual ratio; nav helper
  tests already exist; DB test: debits = credits unaffected, rate function matches the screen figure.

## Left to the builder
Seed percentages (start: growth modules 10% of Pro, advanced 35% of Pro Plus, own branch name 15% of Pro Plus,
then tune until the proof passes), exact tab visuals, keyboard shortcut interplay (G+letter keeps working).
