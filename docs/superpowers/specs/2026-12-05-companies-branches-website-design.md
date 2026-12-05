# Companies, branch names and company websites

Date: 2026-12-05. Status: approved by owner 2026-12-05. Owner choices made 2026-12-05 are marked; the rest are design calls.

## Why

A customer pays for one **company**. Today a "branch" can be given any name and its own website
address, so one paid company can quietly run a second, unrelated business as a "branch". The owner
wants branch names tied to the company, a paid add-on for a branch with a different brand, several
companies per person (each paid for), and a website per company that works like Quickmart: one
store, a branch picker, per-branch prices, stock, campaigns and delivery places.

## Goals

1. Company name is set once when the company is created; the first branch is the **main branch**.
2. Every branch is named **company + place** ("Kaykays Westlands"). The owner types only the place.
3. A branch with a different name ("Zimmerman") needs the paid **Own branch name** add-on, per
   branch. Name only: it stays inside the company's website and branch picker.
4. One person can own several companies; each has its own plan and payment.
5. **One free trial per person**, across all their companies.
6. Website: one store per company. Shopper account and points belong to the company. Prices,
   stock, campaigns and delivery places come only from the selected branch.
7. Shopper logins are **per company**: the same email can sign up at two companies with two
   different passwords; the shopper never learns both run on Denso (replaces the interim silent
   `join_shop`, migration 20261225002).

## Non-goals

- No change to how a branch stores its own prices, stock, books or staff.
- No own website for a branch (that is a second company).
- No online card payment for plans/add-ons (same request + approve flow as other add-ons).

## Anti-goals (a failure even if it works)

- A paid company can still show a branch under an unrelated name, or give a branch its own
  website address/domain, without the add-on.
- An add-on lapsing deletes or hides data.
- A shopper at Company B sees anything from Company A, or is told "this email is used elsewhere".
- Switching branch on the website silently keeps the old branch's price in the cart.

## How it works today (what this builds on)

- Company = `tenants` row (`name`, `owner_user_id`) with `tenant_subscriptions` (plan, `addons text[]`).
- Branch = `businesses` row with `tenant_id`; plan branch limit counted per tenant.
- `fn_branches_share_owner` = same tenant. Website `stores` list = same-tenant businesses with a
  `website_slug`; `switch_my_store(slug)` moves the shopper's account between branches.
- `delivery_zones` are per business and the storefront already returns only the current
  branch's zones.
- `trial_claims` is already keyed by auth user + email (one trial per person) — check it holds
  for a second company created from an existing account.
- Branch names are free text in Business & branches (`BusinessManagementView.tsx`).
- Each branch can have its own `website_slug` and `website_domains` rows.

## Approaches

1. **Build on tenants + businesses (chosen).** Add a place label per branch, compute the name,
   enforce in the DB, add one add-on, make the website address belong to the company.
2. Rebuild branches as child rows of one business. Rejected: every table is keyed per branch.
3. App-only name check. Rejected: breaks the "DB enforces every rule" rule; easy to bypass.

## Design

### 1. Names (DB)
- `businesses.place_label text` (the branch's place) and `businesses.own_name text` (only used
  with the add-on). `businesses.is_main boolean` — exactly one per tenant (partial unique index).
- `businesses.name` becomes **set by trigger**: `own_name` if the branch has the add-on, else
  `tenant.name || ' ' || place_label` (main branch with empty place = company name alone).
  Direct writes to `name` are overwritten; renaming `tenants.name` re-runs it for every branch.
- Migration back-fills: tenant name = current main branch's name; `place_label` = the branch's
  current name with the company name removed from its start (else the whole old name, so
  nothing visible is lost); oldest branch per tenant = main.
- Company rename: Owner only, via RPC, audited, **twice a year** (owner decision); console can override.

### 2. Own branch name add-on
- New `plan_modules` row `own_branch_name`, addable, priced in the console like other add-ons,
  but counted **per branch**: `tenant_branch_addons (tenant_id, business_id, addon, active_until)`.
- Bought through the existing `request_plan_change` / admin-approve flow (or console by hand).
- Lapse: trigger falls back to company + place; `own_name` kept for when it is paid again.
- Plans: **Pro and Pro Plus** may buy it, priced per branch (owner decision). Trial/Starter have one branch.

### 3. Website address belongs to the company
- `website_slug` and `website_domains` move to the tenant (one address per company). Branch
  keeps an internal store key only for the picker. Existing branch slugs: main branch's becomes
  the company's; others get a 90-day redirect to the company address with that branch selected.
- Storefront: `stores` = the tenant's branches with the online shop switched on.

### 4. Several companies per person
- "Start another company" in the company switcher and My Profile -> existing StartScreen /
  PlanChooser with a new tenant. Trial offered only if the person has no `trial_claims` row;
  otherwise pay-first or request + approve.
- Company switcher groups branches by company (branch chooser already does).

### 5. Website: company account, branch everything else
- Shopper account + points + order history belong to the **company** (tenant).
  `customer_accounts` gains `tenant_id`; the customer row per branch stays (books, debts and
  sales stay per branch, as today).
- Points (owner decision): account shows points **per branch plus a total**; a shopper spends
  only the points earned at the branch the order is placed at. No points move between branches.
- Prices, stock, campaigns, adverts, promo codes, delivery zones: from the selected branch only.
- Switching branch: cart re-priced at the new branch; lines it doesn't stock are flagged
  ("Not at Westlands") and left out of checkout until removed or switched back.
- Trace and fix why delivery places from other branches appear (saved account zone or rider
  zones are suspects); the zone list must equal the selected branch's active zones.

### 6. Per-company shopper logins
- As planned 2026-12-03 (memory: separate-customer-accounts-per-shop), with "shop" = company:
  per-company login map (tenant_id + real email -> auth user with internal alias email);
  sign-up / sign-in / reset RPCs; confirm + reset emails in the company's name via Resend;
  Google ID token verified server-side and mapped to the company alias user.
- Remove `20261225002_customer_join_shop.sql` (not on live) and JoinShopForm's "customer at X" text.
- Existing shopper accounts stay where they are, mapped to their current company.

## Tests
- New `supabase/tests/saas/branch_names_test.sh`: name trigger, rename cascade, add-on on/off,
  direct `name` write refused/overwritten, one main per tenant, slug/domain at company level.
- Extend `website/shop_access_test.sh`: per-company logins, same email two passwords, no
  cross-company data, zones per branch, cart re-price on switch.
- One-trial-per-person case in `saas/signup_test.sh`. Cross-tenant release gate unchanged.

## Left to the builder
- Exact UI wording, add-on price default (0 until set in console), redirect implementation detail,
  file split of migrations.
