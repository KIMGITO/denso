# ADR: Checkout before business set-up, and one checkout for upgrades

Status: Proposed (2026-12-07)
Builds on: `2026-12-07-platform-paystack-payments-design.md`, migration `20261231012`.

## Context

Today a new customer chooses a plan, and the same page asks for the business name, a typed
"Payment code" and a "Send request" button. No money moves in the app; an admin approves the
request by hand. Paystack (`platform-pay`) only works for an existing company because
`platform_charges.tenant_id` is required, so a new customer cannot pay online at all.

Owner decisions (2026-12-07):

1. Paying comes first, on its own page. Business details are a separate page after it.
2. Ticking add-ons raises the total; the M-Pesa prompt Paystack sends is for the new total.
3. Ways to pay: M-Pesa (STK prompt), card, and wallet. Paystack has no Google Pay channel in
   Kenya, so the wallet option opens Paystack's card page with `apple_pay` enabled: Apple Pay
   shows on Apple devices, and Chrome offers cards saved in Google Pay.
4. A paid sign-up goes straight to set-up. No admin approval wait (admins still see the payment
   and can void it).
5. Add-ons and plan upgrades for an existing company are charged pro-rata to the paid-up date.
6. No box for typing an M-Pesa code. A "Problem with a payment?" form emails platform admins
   (with the reference, amount and account) and sends the customer a copy.
7. Payment must show fast.

## Decision

### Database: one new migration `20261231013_checkout_before_setup.sql`

**Charges without a company yet**
- `platform_charges.tenant_id` becomes nullable; new `signup_request_id uuid` (FK
  `signup_requests`), `addons text[]`, `days integer`. CHECK: `tenant_id` or `signup_request_id`
  is set. `kind` gains `signup` and `upgrade`.
- `signup_requests.business_name` becomes nullable; `status` gains `checkout` (chosen, not yet
  paid). The "one open request" index covers `checkout` too.

**`start_checkout(p_plan, p_cycle, p_addons)`** (new company, signed-in, verified email)
- Creates or reuses the caller's `checkout` request and replaces its open charge with a new one
  priced on the server: `fn_platform_rate` (plan + add-ons) for one period + set-up fee + VAT
  from `platform_settings`. `days` = the days that period buys.
- Calling it again after add-ons change cancels the old open charge (no payment on it) and
  returns the new one. That is what makes the prompt follow the add-ons.
- Refused while a Paystack attempt is still pending on the charge (the UI locks add-ons while
  waiting).
- Returns the charge with `quotes` per channel (price + Paystack fee = total), like
  `my_platform_charges`.

**`start_upgrade_checkout(p_tenant, p_plan, p_cycle, p_addons)`** (company owner)
- Price = (new daily rate - current daily rate) x days left to `current_period_end`, rounded
  to the cent. Trial, ended or unpaid companies pay a full period instead (same as sign-up).
- Zero or negative (a downgrade or removing add-ons) creates no charge: it applies at the next
  renewal through the existing `request_plan_change` path, without a payment code.

**Settling (`platform_settle_paystack`)**, extended for the two new kinds. Both are
auto-approved because Paystack has verified the money:
- `signup`: `platform_payments` row with `request_id`, kind `subscription`, `days` from the
  charge, `approved_at = now()`; charge `approved`; request `approved`. `can_create_business()`
  is then true, and the existing "request used" trigger moves the payment onto the new company and
  sets the paid-up date when the business is created.
- `upgrade`: payment kind `addon` (add-ons only) or `subscription` with `days = 0` (plan
  change); then `platform_change_plan` + `platform_set_addons` straight away.
- Ledger posting, admin email and the "Payments to approve" list are unchanged; these rows
  arrive already approved, and the admin email says so.

**`report_payment_problem(p_reference, p_message, p_mpesa_text)`**
- New table `platform_payment_problems` (record kept; money rule 1 spirit). Rate-limited
  (5/hour/user). Queues one email per platform admin (`fn_platform_admin_emails`) with the
  reference, amount, channel, status, account email and company or request, plus a copy to the
  customer. New email kind `platform_payment_problem` in the email registry.

### Edge function `platform-pay`

- Ownership check also accepts a `signup` charge whose request belongs to the caller.
- `channel: "wallet"` sends `/transaction/initialize` with `channels: ["card", "apple_pay"]`;
  the checkout is stored as `card` (same fee rate).
- New `cancel` action: verifies with Paystack and marks a still-unpaid pending attempt failed,
  so "Change add-ons" or "Try another way" works at once instead of after 20 minutes.

### App

```
src/components/checkout/
  PayMethodCards.tsx     three large cards: M-Pesa logo / Visa + Mastercard / Google Pay + Apple Pay
  CheckoutPanel.tsx      order lines, method cards, phone (M-Pesa), "Pay KSh 6,120.00" button,
                         waiting / paid / failed states, "Problem with a payment?" link
  usePlatformCheckout.ts start / poll / cancel (shared by sign-up, upgrade, Pay us sheet)
  PaymentProblemSheet.tsx the complaint form
src/assets/payments/     visa.svg, mastercard.svg, googlepay.svg, applepay.svg (mpesa.png exists)
```

- **Sign-up (`StartScreen`)**: Plans → Plan page (add-ons, "Paid to others" estimates, terms; no
  name, no payment code) → **Checkout** → paid → the existing set-up form (business name, phone,
  branch). A `checkout` request left unpaid reopens at checkout next time.
- **Change plan (`PlanUsageCard`)**: same plan page → Checkout with the pro-rata upgrade charge,
  or "Applies at your next renewal" for downgrades.
- **Pay us sheet (`PayPlatformSheet`)**: each charge uses `CheckoutPanel`, so renewals and
  maintenance look the same.
- The typed "Payment code" field is removed from all three places.

### Speed

- Checkout opens at once: the totals come from the catalogue already in `planStore`; the server
  charge is created in the background (debounced 300 ms after an add-on change), and the Pay
  button waits only for that.
- While paying, the app reads `my_platform_attempt` (one database read) every 2 s for the first
  2 minutes, then every 5 s. The webhook settles it. The `status` call that asks Paystack directly
  runs every 15 s as a fallback in case a webhook goes missing.
- The M-Pesa number is filled in from the account's phone when there is one.

## Consequences

- New customers can pay without admin work; admins lose the pre-approval check on sign-up and
  upgrade payments only (renewals and maintenance stay as they are, approved by an admin).
- The `signup_requests` flow now has two shapes: paid checkout (new) and trial / "Ask us"
  (perpetual) / admin create, which are unchanged.
- VAT: if `vat_percent` > 0 the whole amount currently posts to subscription income in the
  platform ledger. VAT is 0 today; a VAT account is out of scope and goes on the To finish list.
- Tests: extend `supabase/tests/saas/platform_payments_test.sh` (sign-up charge, add-on change
  reprices, pending lock, settle → approved → create business → paid-up date, pro-rata maths,
  downgrade = no charge, complaint rows + emails, ledger balanced); `npm test` for the maths
  helper; `deno check platform-pay`.
- Docs (documentation rule): user guide sign-up + plan pages, system doc payments section, PDFs
  rebuilt; `docs/TO_FINISH.md` steps (migration on test, deploy `platform-pay`, Paystack Apple
  Pay domain verification (**You**)).

## Options considered

| Option | Why not |
|---|---|
| Create the company first (empty, locked), then pay against its tenant | Leaves abandoned empty companies; set-up details would come before paying, which the owner asked to reverse. |
| Price the charge in the app and send the amount | Breaks the "amount fixed on the server" rule; anyone could pay less. |
| Paystack Payment Pages / Links for sign-up | No per-customer add-on pricing, no STK prompt in-app, no link to the request. |
| Realtime subscription for payment status | Needs a new RLS policy on `platform_checkouts` and a socket on the auth screens; 2 s RPC polling is simpler and fast enough. |
