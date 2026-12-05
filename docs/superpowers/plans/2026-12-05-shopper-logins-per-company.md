# Per-company shopper logins (Part C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A shopper's login belongs to one company: the same email can have a different password at each company, and no shop shows that others exist.

**Architecture:** Each (company, real email) gets its own Supabase auth user with an internal alias email, linked by a `shopper_logins` map. A new edge function `shop-auth` (service role) does sign-up, sign-in, reset and Google, then returns a normal session, so all existing RLS and `auth.uid()` rules are untouched. Existing shopper accounts are back-filled into the map and keep their login.

**Tech Stack:** Postgres/Supabase migrations, Deno edge function, Resend via `send-email`, React website (`website/src`), bash SQL tests (`supabase/tests/promotions/lib.sh` style), Deno tests (`supabase/tests/functions/`).

**Spec:** `docs/superpowers/specs/2026-12-05-shopper-logins-per-company-design.md` (also section 6 of `2026-12-05-companies-branches-website-design.md`).

## Global Constraints
- Sign-in methods on shop websites: email + password and Google only. Phone code and Apple removed.
- Existing shopper accounts stay where they are, mapped to their current company; nobody is logged out.
- Wrong email and wrong password give the same words. Sign-up with an email that already exists at that company shows the normal "check your email" text and reveals nothing.
- Confirm and reset emails use the company's name and no Denso wording.
- DB enforces access; tables get grants only where read; `service_role` only for the new functions. Push migrations with `scripts/db-push.sh` then `bash scripts/check-live-grants.sh`. No deploy or live push without approval.
- No Claude attribution lines in commits. Commit only your own files; leave the other session's files alone (`src/test/platformPagesTests.ts`, platform-pages files, `src/test/runTests.ts`, `website/worker/plansPage.ts` if modified).
- Shared components only; money/number rules unchanged. Use `./node_modules/.bin/tsc`. Hook bans regex without a tester link and `.catch`.

## Review Focus
- Google token for another company's client, wrong audience, expired, or wrong nonce is refused (Task 3).
- Same email at two companies, one password changed, other still works (Task 1 + 2).
- Email in different case / with spaces maps to the same login (Task 1).
- Back-filled account with a Google-only or password login still signs in (Task 1, 2).
- Sign-up when the email exists in the staff `users` table or at another company creates a separate shopper and touches neither (Task 1).

## File Structure
- `supabase/migrations/20261231002_shopper_logins.sql` (create): table, back-fill, functions, trigger update; removes join-shop use.
- `supabase/migrations/20261225002_customer_join_shop.sql` (delete, not on live) and anything Part B's `20261231001` redefines from it.
- `supabase/functions/shared/shopperLogin.ts` (create): pure helpers (alias email, normalise, Google token checks).
- `supabase/functions/shop-auth/index.ts` (create): the endpoint.
- `supabase/functions/shared/email/` registry entries for shopper confirm + reset (modify).
- `website/src/api.ts`, `store.ts`, `pages/AuthForms.tsx`, `GoogleOneTap.tsx` (modify).
- Tests: `supabase/tests/website/shopper_logins_test.sh` (create), `supabase/tests/functions/shop_auth_test.ts` (create), `shop_access_test.sh` (modify: drop join tests).

---

### Task 1: Login map, back-fill, DB functions

**Files:**
- Create: `supabase/migrations/20261231002_shopper_logins.sql`, `supabase/tests/website/shopper_logins_test.sh`
- Delete: `supabase/migrations/20261225002_customer_join_shop.sql`; check `20261231001_company_website.sql` and later files for use of `fn_account_joined` / `join_shop` and remove the dependency.
- Modify: `supabase/tests/website/shop_access_test.sh` (remove join-shop cases)

**Interfaces:**
- Produces (all `service_role` only, SECURITY DEFINER):
  - `fn_shop_tenant(p_slug text) RETURNS uuid` (company id for a shop slug or branch slug; NULL if none or not open)
  - `shopper_login_find(p_slug text, p_email text) RETURNS uuid` (alias auth user id or NULL)
  - `shopper_login_find_google(p_slug text, p_sub text) RETURNS uuid`
  - `shopper_login_add(p_slug text, p_email text, p_auth_user uuid, p_google_sub text DEFAULT NULL) RETURNS void`
  - Table `shopper_logins(auth_user_id uuid PK, tenant_id uuid, email text, google_sub text NULL, created_at)`, unique `(tenant_id, email)` and partial unique `(tenant_id, google_sub)`; email stored `lower(trim())`; no grants to `authenticated`/`anon`.
- Sign-up trigger `fn_signup_create_customer` also calls `shopper_login_add` when metadata has `real_email`.

- [ ] **Step 1: Write the failing test** `shopper_logins_test.sh` (DB `partb_test` rebuilt via `supabase/tests/promotions/rebuild.sh` then both Part B and this migration applied). Cases: `shopper_login_add` twice for `A@x.test` and ` a@x.test ` at one company -> second is refused (unique); same email at company 1 and 2 -> two rows allowed; `shopper_login_find` is case/space insensitive and returns NULL for an unknown email and for the other company; `authenticated` and `anon` cannot call any of the four functions or select the table; back-fill: seed a `customer_accounts` row with an auth user (email set) before the migration, assert `shopper_login_find(slug, email)` returns that user afterwards; a staff `users` row with the same email is not mapped; creating an auth user with metadata `account_type=customer, shop_slug, real_email` makes the `customer_accounts` row and a `shopper_logins` row.
- [ ] **Step 2: Run to verify it fails** (`bash supabase/tests/website/shopper_logins_test.sh`): functions missing.
- [ ] **Step 3: Write the migration.** Back-fill from `customer_accounts` (tenant from the account's business, email from `auth.users.email` of the account id, `google_sub` from `auth.identities` where provider = 'google'); skip rows where two accounts share (tenant, email) by keeping the oldest. Update `fn_signup_create_customer` to read `real_email` from metadata.
- [ ] **Step 4: Run test to verify it passes**; run `bash supabase/tests/permissions/permissions_test.sh` and the grants check (add `shopper_logins` to the no-client-grant expectations if the check lists tables).
- [ ] **Step 5: Commit** `feat: per-company shopper login map`.

### Task 2: `shop-auth` function: email + password

**Files:**
- Create: `supabase/functions/shared/shopperLogin.ts`, `supabase/functions/shop-auth/index.ts`, `supabase/tests/functions/shop_auth_test.ts`
- Modify: email registry (`supabase/functions/shared/email/`) for types `shopper_confirm` and `shopper_reset`, each taking `{ shopName, code, name }`.

**Interfaces:**
- Consumes: Task 1 functions; `otp_issue`, `otp_check` (keyed by the alias email so codes never cross companies); `send-email`.
- Produces: `POST /functions/v1/shop-auth` with `{ action, shop, ... }`:
  - `signup {name, phone, email, password, offers}` -> `{ success: true }` always (same reply if email exists)
  - `confirm {email, code}` -> `{ success: true, session }`
  - `signin {email, password}` -> `{ success: true, session }` or `{ success: false, error: 'That email or password is not right.' }` (identical for unknown email)
  - `reset_send {email}` -> `{ success: true }` always; `reset {email, code, password}` -> `{ success, session? }`
  - `session` is `{ access_token, refresh_token }`; the browser calls `supabase.auth.setSession`.
- `shopperLogin.ts` exports `aliasEmail(id: string): string` (`shopper-<id>@<ALIAS_DOMAIN env, default shoppers.invalid>`), `normaliseEmail(s: string): string`, `PASSWORD_MIN = 8`.

- [ ] **Step 1: Write failing Deno tests** in `shop_auth_test.ts` for `aliasEmail` (stable, contains no real email), `normaliseEmail` (` A@X.test ` -> `a@x.test`), and a handler test with a faked admin client: unknown email and wrong password return byte-identical bodies; signup for an existing email returns the same body as a new one and creates no second user.
- [ ] **Step 2: Run** `deno test supabase/tests/functions/shop_auth_test.ts` (use the project's existing runner); expect FAIL.
- [ ] **Step 3: Implement.** Signup: `shop_slug` -> `fn_shop_tenant`; if a login exists send a "sign-in notice" mail instead of a code; else create the alias user with `admin.createUser` (password, `email_confirm: false`, metadata `name, customer_phone, account_type: 'customer', offers, shop_slug, real_email`), then `shopper_login_add` happens through the trigger, then issue a code and mail it in the shop's name. Sign-in: find alias, require confirmed, `signInWithPassword` with the alias email via a service-role client, return session. Reset mirrors `auth-otp` using the alias. Rate limits copy `auth-otp` (`enforceRateLimit` per IP and per tenant+email). Never log passwords or codes.
- [ ] **Step 4: Run tests**, expect PASS.
- [ ] **Step 5: Commit** `feat: shop-auth email and password`.

### Task 3: Google per company

**Files:** Modify `supabase/functions/shared/shopperLogin.ts`, `supabase/functions/shop-auth/index.ts`, `shop_auth_test.ts`.

**Interfaces:**
- Produces: `verifyGoogleIdToken(token: string, opts: { audience: string; nonce: string; now: number }): Promise<{ sub: string; email: string; emailVerified: boolean; name?: string }>` (throws on bad signature, audience, issuer, expiry, nonce hash, or unverified email); action `google {credential, nonce}` -> `{ success: true, session }`.
- Consumes: `shopper_login_find_google`, `shopper_login_add`; env `GOOGLE_CLIENT_ID`.

- [ ] **Step 1: Write failing tests** with a locally signed test token and injected keys: wrong audience, expired, wrong nonce, unverified email, tampered signature are each refused; a valid token returns the claims.
- [ ] **Step 2: Run to verify FAIL.**
- [ ] **Step 3: Implement** against Google's JWKS (cached), then find login by (company, sub) or (company, email), else create alias user (confirmed) with the same metadata as sign-up and the new customer; mint a session with `admin.generateLink({type:'magiclink', email: alias})` then verifying the hashed token server-side. A Google login at company B never resolves to company A's user (test with a fake DB).
- [ ] **Step 4: Run tests**, PASS.
- [ ] **Step 5: Commit** `feat: shop-auth google sign-in per company`.

### Task 4: Website uses `shop-auth`

**Files:** Modify `website/src/api.ts`, `website/src/store.ts`, `website/src/pages/AuthForms.tsx`, `website/src/GoogleOneTap.tsx`.

**Interfaces:**
- Produces in `api.ts`: `shopSignUp(form): Promise<void>`, `shopConfirm(email, code): Promise<void>`, `shopSignIn(email, password): Promise<void>`, `shopSendReset(email): Promise<void>`, `shopReset(email, code, password): Promise<void>`, `shopGoogle(credential, nonce): Promise<void>`; each calls `callFunction('shop-auth', { shop: storeSlug(), ... })` and, when a session comes back, `supabase.auth.setSession`.
- Remove: `joinShop`, the `joinShop` call in `store.ts refreshAccount` and `AuthForms.tsx`, the "customer at X" text, the phone-code and Apple buttons, and the redirect-style `signInWithOAuth` Google button (One Tap credential flow stays; the sign-in page shows the Google button rendered through the same credential callback).

- [ ] **Step 1:** Update or add website unit tests where the project has them (`website/` test setup) for `api.ts` error mapping; otherwise rely on `tsc` plus Task 5.
- [ ] **Step 2:** Implement the API wrappers and swap the calls; `GoogleOneTap` posts the credential and nonce to `shopGoogle`.
- [ ] **Step 3:** Run `cd website && ../node_modules/.bin/tsc --noEmit` (or the project's website check): no output.
- [ ] **Step 4: Commit** `feat: website signs in through shop-auth`.

### Task 5: Whole-flow tests, docs, finish

**Files:** Modify `supabase/tests/website/shop_access_test.sh`, `docs/TO_FINISH.md`; progress notes.

- [ ] **Step 1:** Extend `shopper_logins_test.sh` with the cross-company data case: a shopper session at company 1 cannot read company 2's orders, points or customers (existing cross-tenant gate), and each company's staff see only their own shoppers.
- [ ] **Step 2:** Rebuild a fresh DB, run every suite listed in the Part B ledger plus the new ones, and `npm test`; all pass.
- [ ] **Step 3:** Add a "Per-company shopper logins (Part C)" section to `docs/TO_FINISH.md`: `scripts/db-push.sh`, `bash scripts/check-live-grants.sh`, set `GOOGLE_CLIENT_ID` and `ALIAS_DOMAIN` secrets, `npx supabase functions deploy shop-auth --no-verify-jwt`, deploy website, then **You:** sign up once at two companies with one email and different passwords; each shows its own account.
- [ ] **Step 4: Commit** `docs: Part C to finish steps`.

## Self-review
Spec coverage: login map and back-fill (T1), email/password and mail in company name (T2), Google (T3), phone/Apple removal and join-shop removal (T4, T1), tests and to-finish (T5). Phone/Apple per-company is a stated non-goal.
