# Guest Checkout, Order Tracking and Pay Confirmation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task.

**Goal:** Working guest checkout with warnings, a public status link for every order, safe linking of guest orders to a later account, and account holders confirming before they pay.

**Architecture:** `shop-auth` makes guest logins (alias email, `app_metadata.guest`). Orders get a random `tracking_token` read by anonymous RPCs. Linking and confirmation are decided by the server.

**Tech Stack:** website (Vite/React), Supabase Postgres, Deno edge functions.

**Spec:** docs/superpowers/specs/2026-12-13-idle-signout-and-pay-confirm-design.md, part 2.

## Global Constraints
- Anonymous sign-ins stay **off**.
- Guest: first name required, last name optional, phone required, email optional.
- Warning, verbatim: "Guest checkout doesn't create an account. You won't have order history, points or saved details. To follow this order, keep its tracking link, or give the order number and your phone number on the Track page or to customer support."
- Short form for emails and pages: "You ordered as a guest, so you have no account. Keep this link, or use your order number and phone number on our Track page or with our support."
- Confirmation window: 60 seconds. Guests never confirm.
- Public views: no full address, no email, phone partly hidden (`0712 *** 678`), read only.
- A phone match alone never links orders.
- Money via `formatPrice`/`formatMoney`. No raw `<select>`. Never credit Claude in git.

## Review Focus
1. Guest without email: nothing is ever mailed to the `shoppers.invalid` alias. Task 1.
2. Guest's email must not block that person signing up later (it is **not** `real_email`, no `shopper_logins` row). Task 2.
3. An account holder cannot mark themselves a guest to skip confirmation (`app_metadata`, never `user_metadata`). Task 6.
4. Another company's token or phone+number shows nothing on this shop. Task 1.
5. Confirming with a different Google account leaves the first one signed in and the order unpaid. Task 6.

---

### Task 1: Database — tracking, linking, guest email
**Files:** Create `supabase/migrations/20261231044_guest_orders_tracking.sql`, `supabase/tests/website/guest_tracking_test.sh`.

**Produces:**
- `online_orders.tracking_token text not null unique` (two `gen_random_uuid()` without dashes; existing rows filled)
- `order_status_by_token(p_token text) returns jsonb` and `find_order_status(p_slug text, p_number text, p_phone text) returns jsonb` (anon, authenticated). Keys: `orderNumber, status, fulfilment, total, items[{name,quantity,unit,lineTotal}], customerName (first name), phoneMasked, guest, token, createdAt`; shop contact comes from the storefront. No match = `null`.
- `claim_guest_orders(p_tokens text[]) returns integer` (authenticated, non-guest)
- email order payload key `trackingPath` = `/track/<token>`, and `guest: true`

- [ ] **Step 1:** Failing test:
  - right token → the order; wrong token → null; the JSON has no `address`, `email` or full phone
  - `find_order_status` matches number case-insensitively and phone via `fn_phone_key`; wrong phone → null; other company's slug → null; 11th try on one number in 10 minutes refused (`check_rate_limit`)
  - claim: guest order + its token → `account_id` moves, returns 1; guest caller → refused; an account holder's order token → 0; repeat → 0
  - claim with `'{}'`: guest order whose `guest_email` equals the caller's verified `real_email` (same company) moves; same phone, different email → 0
  - guest with no email: order queued/changed → no `email_outbox` row addressed `%@shoppers.invalid`; with email → row to that address
- [ ] **Step 2:** `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh && C=... bash supabase/tests/website/guest_tracking_test.sh` → FAIL.
- [ ] **Step 3:** Migration. Guest = `auth.users.raw_app_meta_data->>'guest' = 'true'`. Redefine `fn_signup_create_customer` (for a guest set account and customer email to `raw_user_meta_data->>'guest_email'` or `''`) and `fn_email_queue_order` (no fallback to the login email for a guest).
- [ ] **Step 4:** Test passes; `permissions_test.sh` and `supabase/tests/email/email_system_test.sh` still pass. Commit.

### Task 2: `shop-auth` guest action
**Files:** Modify `supabase/functions/shop-auth/logic.ts`, `index.ts`. Test `supabase/tests/functions/shop_auth_test.ts`.

**Produces:** action `guest` `{first_name, last_name?, phone, email?, offers?}` → `Reply` with `session`. `Deps.createUser` gains `guest?: boolean` → `app_metadata: { guest: true }`.

- [ ] **Step 1:** Failing tests: returns a session; meta has `guest_email`, no `real_email`; no logins entry for the email, and a later `signup` with it sends a code; missing first name or bad phone → error, nothing created.
- [ ] **Step 2:** `deno test supabase/tests/functions/shop_auth_test.ts` → FAIL.
- [ ] **Step 3:** Implement with a random password and `confirmed: true`; per-IP limit 10 per hour for this action in `index.ts`.
- [ ] **Step 4:** PASS. Commit.

### Task 3: Website guest checkout
**Files:** Modify `website/src/api.ts` (`startGuest` calls `shopAuth('guest', …)`), `website/src/pages/AuthForms.tsx` (`GuestCheckoutForm`, `CheckoutSignIn`), `store.ts`.

**Produces:** `startGuest(f: {firstName; lastName; phone; email; offers}): Promise<string | null>`; `isGuest(session): boolean` from `session.user.app_metadata.guest`.

- [ ] Remove "Save my details" and the anonymous sign-in code; add required phone (`isValidPhone`, `MESSAGES.phone`), optional email, the warning verbatim above the button.
- [ ] A guest sees "Sign in or create an account" where an account is assumed (account menu, Rewards, Regular orders); creating one signs the guest out first.
- [ ] `npm test`, `npx tsc --noEmit -p website`. Commit.

### Task 4: Status link and Track page
**Files:** Modify `website/src/pages/ExtraPages.tsx` (`TrackPage`, `OrderConfirmedPage`), `App.tsx` (`/track/:token`), `api.ts`, `pages/OrdersTab.tsx`. Create `website/src/pages/OrderStatus.tsx`, `website/src/trackedOrders.ts`.

**Consumes:** Task 1 RPCs, `isGuest`.
**Produces:** `rememberToken(token)`, `rememberedTokens(): string[]` (localStorage, last 20).

- [ ] `OrderStatus` shows the public view; used by `/track/:token` and the number+phone result. Wrong details: "We couldn't find an order with those details."
- [ ] `/track` signed out or guest: number + phone form. Account holders keep today's list.
- [ ] Order placed and order pages: status link with **Copy link** and **Share to WhatsApp** (`https://wa.me/?text=`); guests get the short warning and "Create an account". Track pages are `noindex`.
- [ ] Guest placing an order or anyone opening `/track/:token` → `rememberToken`. After a non-guest sign-in call `claim_guest_orders(rememberedTokens())`, then clear them.
- [ ] `tsc`, `npm test`, try in the browser on test. Commit.

### Task 5: Emails, messages, staff search
**Files:** Modify `supabase/functions/shared/email/templates/orders.ts`, `shared/email/types.ts` if needed, `website/src/pages/MessagesTab.tsx`, `src/features/OnlineStoreView.tsx`. Test `supabase/tests/functions/email_render_test.ts`.

- [ ] **Step 1:** Failing test: each of `order_placed, payment_received, payment_failed, order_preparing, out_for_delivery, ready_for_pickup, order_completed, order_cancelled` with `trackingPath` and `links.site` contains `<site>/track/<token>`; with `guest` also the short warning.
- [ ] **Step 2:** `deno test supabase/tests/functions/email_render_test.ts` → FAIL.
- [ ] **Step 3:** `ordersPage(c)` returns the tracking link when present. PASS.
- [ ] **Step 4:** A customer message with `order_id` shows an "Order status" link. In the staff message box, a button inserts the chosen order's link.
- [ ] **Step 5:** Online Store orders get a search box (`Input`) over order number, phone and name. Commit.

### Task 6: Confirm before paying
**Files:** Create `supabase/functions/shared/freshSignIn.ts`, `supabase/tests/functions/fresh_sign_in_test.ts`, `website/src/pages/ConfirmSheet.tsx`. Modify `customer-checkout/index.ts` (`pay`, both networks), `card-payments/index.ts` (`order_start`), `website/src/pages/OrdersTab.tsx`, `api.ts`, `GoogleOneTap.tsx`.

**Produces:** `needsConfirm(accessToken: string, appMetadata: Record<string, unknown>, nowMs: number): boolean`; refusal 401 `CONFIRM_NEEDED` "Confirm it's you to pay."

- [ ] **Step 1:** Failing tests: `amr` password 59 s old → false; 61 s → true; only `token_refresh` 5 s old → true; `oauth`/`otp` fresh → false; no `amr` → true; `appMetadata.guest === true` → false; guest flag only in the token's `user_metadata` → true.
- [ ] **Step 2:** `deno test supabase/tests/functions/fresh_sign_in_test.ts` → FAIL.
- [ ] **Step 3:** Implement; count methods `password, oauth, otp, magiclink, recovery`. Call it before any order change or prompt, after `getUser` has verified the token. PASS.
- [ ] **Step 4:** `ConfirmSheet`: password box or **Continue with Google**. Password uses `shopSignIn(account.email, password)`. Google must return the same user id **before** the session is applied, else "That's a different account." On success run the waiting action (`handlePay` or `handleLink`). Also open it when the server answers `CONFIRM_NEEDED`.
- [ ] **Step 5:** `tsc`, tests, try on test with M-Pesa and card. Commit.

### Task 7: Privacy, terms, documents
- [ ] `PRIVACY.md`, `website/src/infoPages.ts` (`privacy`, `terms`, help "how do I track my order"), `documentation/public/` user guide, `documentation/current/`: what a guest gives and why; kept with the order under the existing retention rule (check it in the privacy text, don't invent one); anyone with the link sees the status view; number + phone shows it; no account. Regenerate references and rebuild PDFs.
- [ ] `docs/TO_FINISH.md`: db push + `check-live-grants.sh`; deploy `shop-auth` (`--no-verify-jwt`), `customer-checkout`, `card-payments`, `email-drain`; ship; test checks (guest order end to end, link from the email, claim, confirm after 2 minutes); promote. Strike the old "switch on Anonymous sign-ins" step (2026-12-10 section). Commit.
