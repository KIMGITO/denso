# Paystack Prompts, Balance, Fees, Payouts and Setup Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A shop with Paystack and no Daraja or Airtel keys sends M-Pesa and Airtel prompts at the till and on its website, with a link and QR as backup. Paystack money sits in its own balance, with fees and payouts recorded. An owner can connect Paystack alone by following the Settings screen, and the Console can switch off ways companies pay Denso.

**Architecture:** A Paystack prompt is an `mpesa_transactions` row with `provider = 'paystack'` and our Paystack reference in `checkout_request_id`, so the existing confirm functions, till queue and order flow are reused. Airtel does the same with `airtel_transactions`. Database wrappers settle the payment, mark it `collected_by = 'paystack'` and record the fee as one `expenses` row in the same transaction. `fn_money_place` is the only place that turns a method into a balance, for both `money_assets` and the books. One database function decides which provider a branch uses.

**Tech Stack:** Supabase Postgres (plpgsql), Deno edge functions, React + TypeScript strict, website (React).

**Spec:** `docs/superpowers/specs/2026-12-12-paystack-mpesa-and-setup-design.md`

## Global Constraints

- Start only after the subscription renewals work (migration `20261231037`) is committed; both touch `payment-sweep` and `docs/`.
- One migration: `supabase/migrations/20261231038_paystack_mpesa.sql`, appended task by task, with a rollback note at the top.
- Redefine every function from its **latest** version (`grep -l` across `supabase/migrations`, last file wins).
- `collected_by`, `provider_fee` and `paid_method` are set by the server only.
- The branch's own Daraja or Airtel keys come first. Their failure never falls through to Paystack.
- The customer pays the exact price. No fee is shown to the shop's customer.
- The fee is Paystack's own `fees` from `/transaction/verify`, never calculated.
- Money settles only from `/transaction/verify`, never from a webhook body, the app or the website. Currency must be `KES`.
- M-Pesa amounts keep `isStkAmount` (whole shillings). Money is `numeric(14,2)`, shown with `formatMoney`.
- New server-only functions: `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role`.
- No raw HTML controls in the app: `Input`, `Switch`, `Checkbox` from `src/components/shared/`.
- No Claude attribution in commits. No deploy and no `db push`; those go on the To finish list.

## Review Focus

1. **Webhook and sweep arrive together, or the webhook repeats:** one payment, one fee (Task 1).
2. **Daraja is connected while a Paystack prompt is waiting:** that prompt still settles through Paystack (Task 3).
3. **Paystack disconnected while a prompt is waiting:** it stays waiting, nothing crashes or is marked failed (Task 3).
4. **Paystack gives no answer when sending:** the row stays Pending and the person is told to check the phone first (Task 2).
5. **Company deletion:** the fee guard must not stop `fn_purge_company` (Task 1).
6. **Two branches share one Paystack account:** each payout is split by its own payments (Task 4).
7. **The customer approves a late prompt after paying by link:** the second payment is flagged, not lost (Task 5).

## Files

| File | Change |
|---|---|
| `supabase/migrations/20261231038_paystack_mpesa.sql` | Create |
| `supabase/functions/mpesa-payments/paystackPrompt.ts` | Create: choose provider, send, settle |
| `supabase/functions/mpesa-payments/index.ts`, `airtel-payments/index.ts`, `customer-checkout/index.ts` | Use it in request/pay/check/status |
| `supabase/functions/payment-sweep/payouts.ts` | Create: read settlements, record payouts |
| `supabase/functions/platform-pay/index.ts`, `src/features/console/ConsolePaystack.tsx`, `src/components/checkout/CheckoutPanel.tsx` | Console switches |
| `src/components/payments/CardChargeSheet.tsx` and the till's prompt wait screen | Link and QR after a failed prompt |
| `supabase/functions/card-payments/index.ts`, `card-webhook/index.ts`, `payment-sweep/index.ts` | Fee, webhook lookup, sweep |
| `src/features/settings/payments/PaystackSetup.tsx`, `paystackGuide.ts` | Guide, switches, status |
| `src/services/repositories.ts`, `src/hooks/usePromptReadiness.ts` | Types, readiness |
| `website/src/api.ts`, `pages/OrdersTab.tsx`, `pages/CartPage.tsx`, `infoPages.ts` | Offer M-Pesa only when it works |
| `supabase/tests/payments/paystack_mpesa_test.sh`, `supabase/tests/functions/paystack_prompt_test.ts`, `src/test/paystackGuideTests.ts` | Create |

---

### Task 1: Database: the Paystack balance, settling with the fee

**Interfaces — Produces:**
- `transactions.collected_by`, `payments.collected_by text CHECK (collected_by = 'paystack')`, nullable
- `mpesa_transactions.provider text NOT NULL DEFAULT 'daraja' CHECK (provider IN ('daraja','paystack'))`; `airtel_transactions.provider text NOT NULL DEFAULT 'airtel' CHECK (provider IN ('airtel','paystack'))`
- `card_payment_settings.prompts_enabled boolean NOT NULL DEFAULT true`, `.last_webhook_at timestamptz`, `.payout_to text NOT NULL DEFAULT 'Bank' CHECK (payout_to IN ('Bank','M-Pesa'))`
- `card_payments.paid_method text CHECK (paid_method IN ('Card','M-Pesa','Airtel Money'))`, null = Card
- `expenses.provider_fee boolean NOT NULL DEFAULT false`
- `fn_money_place(p_method text, p_collected_by text) RETURNS text` → `'Paystack'` or the method
- `fn_prompt_provider(p_business_id uuid, p_method text) RETURNS text` → `'own' | 'paystack' | NULL`
- `website_accepts_mpesa(p_slug text) RETURNS boolean` (anon, authenticated); `website_accepts_airtel` redefined on the same rule
- `settle_paystack_prompt(p_reference text, p_success boolean, p_amount numeric, p_fee numeric, p_raw jsonb) RETURNS text` (finds the M-Pesa or Airtel row itself)
- `settle_paystack_card(p_reference text, p_success boolean, p_amount_paid numeric, p_fee numeric, p_provider_reference text, p_card_brand text, p_card_last4 text, p_paid_method text, p_failure_reason text, p_raw jsonb) RETURNS text`

- [ ] **Step 1: Write `supabase/tests/payments/paystack_mpesa_test.sh`** (source `../promotions/lib.sh`, branch `b1000000-…`). Assertions:
  - Provider, for M-Pesa and again for Airtel Money: method off → empty; own keys → `own`; own keys and Paystack → `own`; Paystack only → `paystack`; `prompts_enabled=false` → empty; neither → empty. `website_accepts_*` is `t` exactly when it is not empty.
  - Walk-in M-Pesa prompt of 1000, fee 15: result `recorded`; one `payments` row of 1000.00 with method `M-Pesa` and `collected_by = paystack`; one `expenses` row `Payment fees` 15.00 with `provider_fee`; **Paystack balance +985.00, M-Pesa balance unchanged**; debits = credits and the Paystack account equals the Paystack balance.
  - The same call again: `duplicate`, one payment, one fee.
  - The same prompt for a customer with debt 600: debt 0, wallet +400, all 985.00 in Paystack. Voiding that payment takes 1000.00 back out of Paystack (the fee stays) and the books still agree.
  - Till prompt: `till_queued`; a sale saved with that code has `collected_by = paystack`, counted once. A sale saved first with a typed code moves from M-Pesa to Paystack when its proof links. Removing the sale takes the money out of Paystack.
  - Online order by prompt: `paid`, one sale in Paystack, one fee. Airtel prompt: the same, method `Airtel Money`.
  - Paystack card of 2000, fee 58: Paystack +1942.00, Card unchanged. With `p_paid_method = 'M-Pesa'` the sale and payment say M-Pesa.
  - A card sale with no Paystack payment still counts in Card. A Daraja prompt still counts in M-Pesa.
  - Failed: no payment, no fee. Success with fee null or 0: payment, no fee row.
  - As owner: setting `collected_by` on a sale or payment has no effect or errors; changing, removing, deleting or inserting a `provider_fee` expense errors with `Paystack's fee`; an ordinary expense paid from `Paystack` is refused.
  - `fn_purge_company` succeeds for a due company with a fee row.
- [ ] **Step 2: Run:** `export C=supabase_db_isms-seedtest; bash supabase/tests/promotions/rebuild.sh && bash supabase/tests/payments/paystack_mpesa_test.sh`. Expected: fails, function does not exist.
- [ ] **Step 3: Write the migration.**
  - Allow `Paystack` in `money_assets_method_check`, `expenses_payment_method_check` and `fn_post_money_asset`, not in `payments` or `process_business_payment`. Add `Paystack` → `paystack` to `acc_money_key` and account `1040 Paystack (not yet paid out)` to both lists in `acc_ensure_accounts`.
  - Find every caller with `grep -nE "fn_post_money_asset\(|acc_money_key\(" supabase/migrations`, and pass `fn_money_place(...)` wherever the row is a sale, a payment, or a customer ledger row that came from a payment. Refund payouts, expenses and supplier payments stay on the typed method.
  - `collected_by` is set by: the settle wrappers through a transaction-local `set_config('isms.collected_by', …)` read by a `BEFORE INSERT` trigger; and the sale triggers when `payment_ref` or a linked proof belongs to a Paystack payment. Changing it on a saved sale moves the balance and reposts the books.
  - Provider: `fn_method_enabled`, then a row in `mpesa_payment_secrets` or `airtel_payment_secrets`, then `card_payment_secrets` + `prompts_enabled`. The edge function repeats the live/test key check, which the database can't do.
  - `settle_paystack_prompt`: refuse a row whose provider isn't `paystack`; call the existing confirm function with the reference as the receipt; record the fee if the row is now `Completed`. `settle_paystack_card` the same around `settle_card_payment`, which now uses `paid_method` for the payment and the order's sale.
  - Fee insert: payment method `Paystack`, `reference_id = 'paystack-fee-' || reference`, `staff_name = 'Paystack'`, `ON CONFLICT DO NOTHING` on `uq_expenses_reference`. The existing expense triggers do the posting.
  - Guard trigger on `expenses`: "This is Paystack's fee. It can't be changed." Allowed only under the fee function's own flag or `isms.company_purge`.
- [ ] **Step 4: Update the constraint list in `src/test/runTests.ts:1632`.** Rebuild; run the new test, every `supabase/tests/payments/*.sh` and `sales/*.sh`, `saas/company_archive_test.sh` and `permissions/permissions_test.sh`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: Paystack balance, prompts and fees in the database`.

### Task 2: Sending prompts through Paystack

**Interfaces — Consumes:** Task 1 functions. **Produces**, in `mpesa-payments/paystackPrompt.ts`:
- `paystackKeyFor(admin, businessId: string): Promise<string | null>` (applies `paystackKeyAllowed`)
- `promptProvider(admin, businessId: string, method: "M-Pesa" | "Airtel Money"): Promise<"own" | "paystack" | null>`
- `sendPaystackPrompt(admin, secret: string, p: { reference: string; phone: string; amount: number; email: string; network: "mpesa" | "atl"; purpose: "till" | "online_order" }): Promise<{ sent: true } | { sent: false; uncertain: boolean; detail: string }>`
- `settlePaystackPrompt(admin, secret: string, row: { reference: string; amount: number }): Promise<{ status: "Pending" | "Completed" | "Failed" }>`

- [ ] **Step 1: Write `supabase/tests/functions/paystack_prompt_test.ts`** with a stubbed `fetch` and a fake `admin`:
  - sends `POST /charge` with `{ amount: 100000, currency: "KES", mobile_money: { phone: "+254712345678", provider: "mpesa" } }` for KSh 1,000; Airtel sends `provider: "atl"`;
  - refused, or `data.status === "failed"` → `sent: false, uncertain: false`, with Paystack's words, and the row settled as failed;
  - a timeout → `uncertain: true`, and no settle call;
  - settle: verify `success` → `settle_paystack_prompt` with amount 1000 and fee 15 from `fees: 1500`; `failed` → `p_success: false`; `ongoing`/`pending`, an HTTP error or `USD` → Pending and no settle call.
- [ ] **Step 2: Run** `deno test -A supabase/tests/functions/paystack_prompt_test.ts`. Expected: fails, module not found.
- [ ] **Step 3: Write `paystackPrompt.ts`.** Reuse `paystack`, `newReference`, `toSubunits`, `fromSubunits`, `transactionOutcome`. Move `MPESA_CHARGE_TIMEOUT_MS` from `platform-pay` to `shared/timeouts.ts` and use it in both.
- [ ] **Step 4: Wire it in.**
  - `mpesa-payments` `request`: all current checks stay. For `paystack`, insert the row (`provider`, `checkout_request_id` and `merchant_request_id` = reference) **before** sending. Email: customer's, else the branch's, else the owner's. `uncertain` → 504 `STK_UNCERTAIN`, "Paystack is slow to answer. Check the phone for the prompt before trying again." Refused → 502 `STK_REJECTED`.
  - `check`: choose by the row's `provider`, not the branch's current one.
  - `status`: add `promptProvider`; `configured` still means Daraja keys.
  - `airtel-payments` `request`, `check`, `status`: the same, with `airtel_transactions.reference` and `provider`.
  - `customer-checkout` `pay`: same, using `record_order_checkout` then setting `provider`, both before sending; Airtel the same on its own table. No provider → the existing `METHOD_OFF` message. `check` chooses by the row.
- [ ] **Step 5: Run** `deno test -A supabase/tests/functions/` and `deno check` on the three `index.ts` files and `platform-pay/index.ts`. Expected: pass.
- [ ] **Step 6: Commit** `feat: M-Pesa and Airtel prompts through Paystack`.

### Task 3: Webhook, sweep and card fees

**Interfaces — Consumes:** `settlePaystackPrompt`, `paystackKeyFor`, `settle_paystack_card`. **Produces**, in `card-webhook/findPayment.ts`: `findPayment(admin, refs: string[]): Promise<{ kind: "card" | "mpesa" | "airtel"; row: any } | null>`.

- [ ] **Step 1: Add failing tests to `paystack_prompt_test.ts`:** `findPayment` finds a card first, then an M-Pesa or Airtel row only when `provider = 'paystack'`, else null. Export `settleOverduePrompt(admin, row, keysFor)` from `mpesa-payments/settle.ts` and test: a `paystack` row never calls Safaricom, even when the branch has Daraja keys; a `paystack` row with no saved key returns Pending with no settle call; a `daraja` row uses Daraja as now.
- [ ] **Step 2: Run it.** Expected: fails.
- [ ] **Step 3: Implement.**
  - `card-webhook`: use `findPayment`; after a good signature set `last_webhook_at = now()` for that branch, also for repeats. M-Pesa and Airtel rows go to `settlePaystackPrompt`. Card rows call `settle_paystack_card` with `fromSubunits(verify.data.fees ?? 0)`.
  - `card-payments` `refresh`: the same, with the fee. A card-reader payment's verify answer carries no fee, so look it up from its transaction when Paystack gives one; otherwise pass null and log `paystack_fee_missing`.
  - `payment-sweep`: select `provider` and call `settleOverduePrompt`; add overdue Paystack rows from `airtel_transactions`, and make `run_payment_sweep` wake for them.
- [ ] **Step 4: Run** `deno test -A supabase/tests/functions/` and `deno check` on the three functions. Expected: pass.
- [ ] **Step 5: Commit** `feat: settle Paystack M-Pesa and record fees from the webhook and the sweep`.

### Task 4: Payouts

**Interfaces — Produces:**
- Table `paystack_payouts (id uuid, business_id uuid, settlement_id text, amount numeric(14,2), paid_to text, settled_on date, payments_count integer, created_at)`, unique `(business_id, settlement_id)`; members with `payments.view` can read, only the server writes.
- `record_paystack_payout(p_business_id uuid, p_settlement_id text, p_settled_on date, p_references text[]) RETURNS numeric`
- `payouts.ts`: `recordPayouts(admin, businessId: string, secret: string): Promise<number>`

- [ ] **Step 1: Add to the database test:** two matched payments (985.00 and 1942.00) and one unknown reference → 2927.00 leaves Paystack and enters Bank; debits = credits; a second call returns 0 and moves nothing; `payout_to = 'M-Pesa'` sends it to M-Pesa; a payment from before the fee record is ignored; two branches with the same settlement each get only their own payments; a reference already in one payout can't be in another.
- [ ] **Step 2: Add Deno tests for `recordPayouts`:** only `status=success` settlements are used; all pages of `GET /settlement/{id}/transactions` are read; a failed read records nothing for that settlement.
- [ ] **Step 3: Run both.** Expected: fail.
- [ ] **Step 4: Implement.** The amount comes from our own rows (paid amount less fee), never from Paystack's total. Add source type `paystack_payout` to `acc_post_source`, and a per-payment payout mark so nothing is paid out twice. `payment-sweep` runs it once a day per connected branch, reading the last 14 days. Show payouts on Payments → Card payments, with date, amount and where it went.
- [ ] **Step 5: Run both tests and the permissions test.** Expected: pass. **Commit** `feat: record Paystack payouts`.

### Task 5: Payment link and QR after a prompt

**Interfaces — Consumes:** `settlePaystackPrompt`, `settle_paystack_card`. **Produces:** `card-payments` actions `charge` and `order_start` accept `allowPhone: boolean` and `afterPrompt?: string` (the prompt's row id); `paidMethod(verifyData): "Card" | "M-Pesa" | "Airtel Money"` in `paystack.ts`.

- [ ] **Step 1: Write failing Deno tests:** `paidMethod` gives Card for `channel: "card"`, Airtel Money when a `mobile_money` answer names Airtel, M-Pesa for any other `mobile_money`; with `allowPhone` the page gets `["mobile_money","card"]`, or only `["mobile_money"]` when online cards are off; `afterPrompt` is settled first, and the link is refused with "This prompt was just paid." when it is paid, or "Wait for the prompt to finish." while it is under 180 seconds old and still pending.
- [ ] **Step 2: Run.** Expected: fail. **Step 3: Implement the server part.** Run again. Expected: pass.
- [ ] **Step 4: Till and Payment Prompts:** after a failed or timed-out Paystack prompt, a "No prompt? Pay with a link" button opens the QR and link from `CardChargeSheet` (move that part into `src/components/payments/PayLinkQr.tsx` and use it in both). When paid, the sale is saved with `paidMethod` and the link's reference as its code.
- [ ] **Step 5: Website:** the same button on the order page after a failed or timed-out prompt, opening Paystack's page.
- [ ] **Step 6: Add a database test:** an order paid by link, then its old prompt also succeeds → one sale, the order is flagged with "may need a refund", and the extra money is in the Paystack balance once. Make `confirm_online_order_payment`'s flagged path record that money as an unmatched payment for Paystack rows. Run it, `npx tsc --noEmit` and `npm test`. Expected: pass.
- [ ] **Step 7: Commit** `feat: pay by link or QR when a prompt does not arrive`.

### Task 6: Setup screen and till readiness

**Interfaces — Produces:**
- `CardStatus` gains `promptsEnabled: boolean`, `payoutTo: 'Bank' | 'M-Pesa'`, `lastWebhookAt: string | null`, `settledWithoutWebhook: boolean`, `darajaConnected: boolean`; `saveSettings` gains `promptsEnabled: boolean` and `payoutTo`.
- `paystackGuide.ts`: `keyProblem(key: string, testSystem: boolean): string | null` and `webhookLine(s: Pick<CardStatus,'lastWebhookAt'|'settledWithoutWebhook'>): { tone: 'ok' | 'wait' | 'warn'; text: string }`.

- [ ] **Step 1: Write `src/test/paystackGuideTests.ts`** and register it in `runTests.ts`:
  - `keyProblem('pk_live_x', false)` = "That is the public key. Copy the Live Secret Key, which starts with sk_live_."
  - `keyProblem('sk_test_x', false)` = "That is a test key. Switch Paystack to Live, then copy the Live Secret Key."
  - `keyProblem('sk_live_abc', false)` and `keyProblem('sk_test_abc', true)` = null; any other text = "That isn't a Paystack secret key. It starts with sk_live_."
  - `webhookLine`: a date → ok, starts "Working, last "; no date → wait, "Waiting for the first one"; no date and `settledWithoutWebhook` → warn, "Paystack isn't sending updates. Copy the address again into Live Webhook URL."
- [ ] **Step 2: Run** `npm test`. Expected: fails.
- [ ] **Step 3: Implement the helpers and the server fields.** `settledWithoutWebhook` is true when a Paystack payment succeeded since the settings were saved and `last_webhook_at` is null.
- [ ] **Step 4: Rebuild `PaystackSetup.tsx`** to the spec's layout and wording, six numbered steps. Links, opened the way the app opens outside links on desktop and Android: `https://dashboard.paystack.com/#/signup` and `https://dashboard.paystack.com/#/settings/developers`. Say the Callback URL can stay empty. `Switch` for cards online and for M-Pesa and Airtel prompts; `Segmented` for "Paystack pays us into" Bank or M-Pesa; with Daraja connected show "Your own Daraja is connected, so M-Pesa prompts use it." Keep the card reader ID under "Card reader (optional)". Save calls `forgetPromptReadiness()`.
- [ ] **Step 5: Readiness:** in `usePromptReadiness`, M-Pesa and Airtel are each connected when their `promptProvider` is not null. Its "isn't connected" message gets an **Open payment settings** link for people with `settings.integrations`. Add "No Daraja? Connect Paystack" in `MpesaSetup.tsx` and in Selling online, opening Settings → Paystack. Rename the section "Paystack (cards and mobile money)" in `sections.ts` and update `settingsSectionsTests.ts` if it checks the title.
- [ ] **Step 6: Run** `npx tsc --noEmit && npm test`. Expected: pass. Then look at the screen at phone and laptop width, light and dark.
- [ ] **Step 7: Commit** `feat: step-by-step Paystack setup`.

### Task 7: Website checkout

**Interfaces — Consumes:** `website_accepts_mpesa`. **Produces:** `acceptsMpesa(): Promise<boolean>` in `website/src/api.ts`; on an error it returns **true** (today's behaviour; the server still refuses if it is off).

- [ ] **Step 1:** In `OrdersTab.tsx` replace `mpesa: true` with the answer (start at `true`). When neither mobile method is on and cards are, choose card and hide the phone option. When nothing is on, show "This shop isn't taking payments online right now. Please contact the shop." with no pay button.
- [ ] **Step 2:** In `CartPage.tsx` build `payWays` from the same answers, and make the M-Pesa text in `infoPages.ts` and the failed-card message name only ways the shop takes.
- [ ] **Step 3: Run** the website's type check and build. Expected: no errors. Check an order page for: both, M-Pesa only, card only, neither.
- [ ] **Step 4: Commit** `feat: website offers only the payments the shop takes`.

### Task 8: Console switches for paying Denso

**Interfaces — Produces:** `platform_settings.pay_mpesa`, `pay_card`, `pay_wallet boolean NOT NULL DEFAULT true`; `platform_set_pay_ways(p_mpesa boolean, p_card boolean, p_wallet boolean) RETURNS void` (platform admins); `platform_pay_ways() RETURNS jsonb` (authenticated).

- [ ] **Step 1: Write `supabase/tests/saas/pay_ways_test.sh`:** an owner can't set them; all off is refused with "Keep at least one way to pay."; `platform_pay_ways` returns what was saved; `platform_start_attempt` refuses a switched-off channel with "That way of paying is switched off."; an automatic renewal (`p_auto`) with card off still starts.
- [ ] **Step 2: Run.** Expected: fails. **Step 3: Write it**, with the wallet checked in `platform-pay`, since the database stores it as card. Add three `Switch` rows in `ConsolePaystack.tsx`; `CheckoutPanel` hides what is off and preselects the first that is on.
- [ ] **Step 4: Run the test, `renewals_test.sh`, `platform_payments_test.sh`, the Deno tests, `npx tsc --noEmit` and `npm test`.** Expected: pass. **Commit** `feat: Console switches for how companies pay`.

### Task 9: Documents and To finish

- [ ] **Step 1:** Update `documentation/current/02` (payment methods, Settings), `03` (section 13), `04` (functions, tables, flow), `documentation/public/02`, `05`, `06` (no prices). Run `python3 documentation/tools/generate_reference.py`, then both PDF builders. Expected: no errors.
- [ ] **Step 2:** Add to `docs/TO_FINISH.md`, in order: ship to test; **You:** save a Paystack **test** key on a Denso Test branch without Daraja and paste the webhook address; pay one website order and one till sale by M-Pesa, one by Airtel, one by card and one by link; check "Payment updates" says Working, Finance shows "Payment fees" and the **Paystack** balance rose by amount minus fee; after a payout, check it moved to Bank; in the Console switch Card off and see it gone from a company's checkout, then switch it on; **You:** ask Paystack whether M-Pesa and Airtel need switching on per account and whether tax is added to fees; promote; `bash scripts/check-live-grants.sh`.
- [ ] **Step 3:** Run every check once more: all `supabase/tests/payments/*.sh` and `saas/*.sh`, permissions, `deno test -A supabase/tests/functions/`, `npx tsc --noEmit`, `npm test`. Report the results as they are.
- [ ] **Step 4: Commit** `docs: Paystack M-Pesa, fees and setup`.
