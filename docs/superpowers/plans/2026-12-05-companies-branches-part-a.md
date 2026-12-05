# Companies and branch names (Part A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Branch names are company + place (DB-enforced), a paid per-branch "Own branch name" add-on, company rename twice a year, and one person can start several companies.

**Architecture:** One migration `20261230001_company_branch_names.sql` adds `place_label / own_name / is_main` to `businesses` and a BEFORE trigger that computes `name`; `tenant_branch_addons` holds the per-branch add-on; `create_business_with_owner` gains `p_tenant_id` and honours `p_new_company` for everyone. The app shows the company name as a fixed prefix and asks only for the place.

**Tech Stack:** Postgres (Supabase) plpgsql, bash DB tests (`supabase/tests/promotions/lib.sh`), React + Zustand app.

**Spec:** `docs/superpowers/specs/2026-12-05-companies-branches-website-design.md` (sections 1, 2, 4). Part B (website, section 3 + 5) and Part C (per-company shopper logins, section 6) get their own plans.

## Global Constraints

- DB enforces every rule; app checks are only for nicer messages.
- New tables: RLS on, `GRANT SELECT ... TO authenticated` where the app reads them.
- Shared components only (`Input`, `Switch`, `SearchableDropdown`...); raw controls met in an edited form are replaced.
- Nothing is pushed to test or live DB; `docs/TO_FINISH.md` gets the steps.
- Tests run in their own DB: `DB=names_test bash supabase/tests/promotions/rebuild.sh`.
- Commits: conventional type, no Claude attribution lines.

## Builder calls (spec left these open)

- Website slug/domain stay on `businesses`; the main branch's are the company's (Part B adds the guard and redirect).
- A client write to `businesses.name` is read as the place (or as the own name when the add-on is active), so the current app and old clients keep working.
- `own_branch_name` price starts NULL: the existing rule "no price, can't be requested" applies until the console sets one.
- Which plans may buy it: new `plans.branch_name_addon` flag, true for `pro` and `pro_plus`.
- The main branch can't be closed while other branches are open.
- A branch whose old name doesn't start with the company name keeps that old name as its place ("Kaykays Zimmerman").

## Review Focus

1. Company rename that collides with another company's branch name -> refused, nothing renamed.
2. Owner types the full name "Kaykays Westlands" as a place -> stored place "Westlands", not "Kaykays Kaykays Westlands".
3. Two branches of one company with the same place -> refused.
4. Add-on lapses -> name falls back on the nightly refresh; `own_name` kept and returns when renewed.
5. Owner of company A with an approved request starts company B -> a new tenant, not a branch of A.

---

### Task 1: Branch names, main branch, company rename (DB)

**Files:**
- Create: `supabase/migrations/20261230001_company_branch_names.sql` (sections 1-3)
- Create: `supabase/tests/saas/branch_names_test.sh`

**Interfaces:**
- Produces: columns `businesses.place_label text`, `businesses.own_name text`, `businesses.is_main boolean NOT NULL DEFAULT false`; unique index `businesses_one_main` on `(tenant_id) WHERE is_main AND deleted_at IS NULL`.
- `fn_strip_company(p_name text, p_company text) RETURNS text` (immutable): `''` when equal (case-insensitive), the rest when it starts with company + space, else trimmed name.
- `fn_branch_addon_active(p_business_id uuid, p_addon text) RETURNS boolean`.
- Trigger `trg_branch_name` BEFORE INSERT OR UPDATE OF name, place_label, own_name, tenant_id, is_main, deleted_at (sorts after `trg_b_branch_limit`, before `trg_business_name_unique`).
- Table `tenant_name_changes (id, tenant_id, old_name, new_name, changed_by, by_platform boolean, changed_at)`.
- `rename_company(p_business_id uuid, p_name text) RETURNS jsonb` -> `{name, renames_left}`; errors: "Only the company owner can rename the company.", "A company name can be changed twice a year. You can change it again on <date>."
- `get_branch_naming(p_business_id uuid) RETURNS jsonb` -> `{company_name, is_main, place_label, own_name, own_name_active, own_name_until, renames_left, next_rename_at, addon_allowed, is_company_owner}`.

- [ ] **Step 1: Write the failing tests** (`branch_names_test.sh`, fixture: B1 "Main" main, B2 inserted as "Branch Two" then moved into B1's company)
  - `eq "first branch is main" is_main(B1) t`; `eq "second is not" is_main(B2) f`
  - `eq "moved branch keeps old name as place" name(B2) "Main Branch Two"`
  - `owner: update businesses set name='Westlands' where id=B2` -> `eq name "Main Westlands"`, `place_label "Westlands"`
  - `owner: update ... name='Main Karen'` -> place `Karen` (company prefix stripped)
  - `owner: update ... own_name='Zimmerman'` without add-on -> name stays `Main Karen`
  - new branch via `create_business_with_owner('Main Karen',...)` -> refused `already has a branch`
  - `owner: update businesses set is_main=true where id=B2` -> `has "only ... main"` refusal
  - `rename_company(B1,'Kaykays')` -> B1 `Kaykays`, B2 `Kaykays Karen`; second rename ok; third -> `twice a year`
  - admin `rename_company` beyond the limit works
  - manager `rename_company` -> `Only the company owner`
  - rename to another company's branch name -> refused and B1 name unchanged
  - closing B1 (main) while B2 open -> `main branch`
- [ ] **Step 2: Run** `DB=names_test bash supabase/tests/promotions/rebuild.sh && DB=names_test bash supabase/tests/saas/branch_names_test.sh` -> FAILs (columns missing).
- [ ] **Step 3: Implement** columns, back-fill (tenant name = oldest open branch's name; oldest = main; `place_label = fn_strip_company(name, tenant.name)`), trigger, `AFTER UPDATE OF name ON tenants` cascade (`UPDATE businesses SET name = name` for the tenant's open branches, so the unique check runs), `rename_company`, `get_branch_naming`.
  Trigger rules: on INSERT with no open main in the tenant -> `is_main := true`; client write of `name` (name changed, place/own unchanged) -> own_name if add-on active else place; tenant move -> lose `is_main` if target has one, empty place re-derived from OLD.name; non-main with empty place -> "Type the branch's place, e.g. Westlands."; duplicate place (case-insensitive, open, same tenant) -> "This company already has a branch at <place>."; `is_main` change by `authenticated` -> "Only support can change the main branch."; closing main while others open -> "This is the main branch. Close the other branches first."; finally `name := own_name` (add-on active) / tenant name / tenant name || ' ' || place.
- [ ] **Step 4: Run tests** -> all pass; run `saas/plans_test.sh`, `saas/memberships_test.sh`, `saas/company_archive_test.sh` on a fresh rebuild -> still pass.
- [ ] **Step 5: Commit** `feat: branch names are company + place, main branch, company rename twice a year`

### Task 2: Own branch name add-on (DB)

**Files:**
- Modify: `supabase/migrations/20261230001_company_branch_names.sql` (section 4)
- Modify: `supabase/tests/saas/branch_names_test.sh`

**Interfaces:**
- Consumes: `fn_branch_addon_active`, `trg_branch_name` (Task 1).
- Produces: `plans.branch_name_addon boolean` (true: pro, pro_plus); `plan_modules` row `own_branch_name` (advanced, addable, price NULL); table `tenant_branch_addons (tenant_id, business_id, addon, active_until, updated_at, updated_by, PK(business_id, addon))`, SELECT for branch members.
- `request_module(...)` for `own_branch_name`: plan must have `branch_name_addon` ("The Own branch name add-on is for Pro and Pro Plus."); pending-unique per branch.
- `platform_decide_module_request(...)` approve for `own_branch_name`: `active_until = greatest(active_until, now()) + 1 month`, branch name refreshed.
- `platform_set_branch_addon(p_business_id uuid, p_active_until timestamptz) RETURNS boolean` (admin only, logged; NULL removes).
- `fn_refresh_branch_names() RETURNS integer` + cron `branch-names-refresh` `'10 0 * * *'`.

- [ ] **Step 1: Tests**: owner request on pro_plus with no price -> `no price yet`; admin sets price, owner requests for B2 -> id; second request same branch -> `already requested`; Starter plan -> `Pro and Pro Plus`; admin approves with payment -> B2 name `Zimmerman`; `platform_set_branch_addon(B2, now()-interval '1 day')` then `fn_refresh_branch_names()` -> `Kaykays Karen`, own_name still `Zimmerman`; renew -> `Zimmerman`; owner can't insert into `tenant_branch_addons` -> `permission denied`.
- [ ] **Step 2: Run** -> FAIL.
- [ ] **Step 3: Implement** as in Interfaces (redefine both functions whole, keep existing behaviour for other modules; pending index becomes `(tenant_id, module_key, CASE WHEN module_key='own_branch_name' THEN business_id ELSE '00000000-0000-0000-0000-000000000000' END)`).
- [ ] **Step 4: Run** branch_names + `saas/console_test.sh` -> pass.
- [ ] **Step 5: Commit** `feat: own branch name add-on per branch for Pro and Pro Plus`

### Task 3: Several companies per person (DB)

**Files:**
- Modify: `supabase/migrations/20261230001_company_branch_names.sql` (section 5)
- Modify: `supabase/tests/saas/signup_test.sh` (one-trial case), `branch_names_test.sh`

**Interfaces:**
- `create_business_with_owner(p_name, p_type, p_country, p_currency, p_logo_url, p_description, p_address, p_plan_code text DEFAULT NULL, p_new_company boolean DEFAULT false, p_tenant_id uuid DEFAULT NULL) RETURNS uuid` (old 9-arg version dropped).
  `p_new_company` -> new company for anyone (admin plan / approved request / trial if `fn_can_start_trial` / else `plan_required`); first branch is main with empty place. Else `p_tenant_id` (must be owned; admin any) else oldest owned tenant else new company.
- `my_signup_state()` adds `companies` count (existing keys unchanged).

- [ ] **Step 1: Tests**: owner with trial already claimed calls `p_new_company=true` -> `plan_required`; admin approves a signup request for owner, owner calls with `p_new_company=true, p_name='Zebra'` -> new tenant `Zebra`, branch is_main, A's branches unchanged; owner adds branch with `p_tenant_id` = Zebra tenant, name `Mall` -> `Zebra Mall`; manager passing `p_tenant_id` of a tenant they don't own -> refused; new user starting a trial then a second company -> second refused with `plan_required`.
- [ ] **Step 2-4:** run -> fail, implement, run branch_names + signup + plans tests -> pass.
- [ ] **Step 5: Commit** `feat: one person can start several companies; trial once per person`

### Task 4: App screens

**Files:**
- Modify: `src/features/BusinessManagementView.tsx` (new-branch and edit forms; new company card)
- Create: `src/features/business/CompanyNameCard.tsx`
- Modify: `src/stores/businessStore.ts` (`addBusiness` passes `p_tenant_id`), `src/stores/authStore.ts` (`createBusinessWithOwner(..., newCompany?: boolean)`)
- Modify: `src/components/signup/StartScreen.tsx` / `src/app/auth/AuthPortal.tsx` only as needed for "Start another company"

**Interfaces:**
- Consumes: `get_branch_naming`, `rename_company`, `create_business_with_owner(p_tenant_id, p_new_company)`.

- [ ] **Step 1:** New-branch form: label "Place", fixed company-name prefix shown before the `Input`, preview line "Branch name: Kaykays Westlands"; toast text "Type the branch's place, e.g. Westlands."
- [ ] **Step 2:** Edit form: same place box; when `own_name_active`, a "Branch name" box for the own name; when not, a short line "Want a different name for this branch? Ask for the Own branch name add-on." (Pro/Pro Plus only).
- [ ] **Step 3:** `CompanyNameCard` (Owner): company name, Rename (sheet with `Input`), "N changes left this year" / "Next change on <date>".
- [ ] **Step 4:** "Start another company" button (Owner) opens the start/plan flow with `newCompany = true`.
- [ ] **Step 5:** `npx tsc --noEmit -p .` and `npm run lint` (if present) pass; commit `feat: branch place box, company name card, start another company`.

### Task 5: Finish list

- [ ] Add Part A steps to top of `docs/TO_FINISH.md` (db push via `scripts/db-push.sh`, `bash scripts/check-live-grants.sh`, set add-on price in console, check names on live). Commit `docs: to finish steps for company branch names`.
