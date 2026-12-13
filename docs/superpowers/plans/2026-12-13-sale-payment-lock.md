# Sale Payment Proof and Lock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prompts only for sales (debts: managers), mobile money sales proven or manager-approved, paid sales locked, Quick Sale removed.

**Architecture:** The database decides: new permissions, a proof trigger and approval table, and a trigger freezing saved sales. The app mirrors it with a persisted "payment lock" on the POS cart.

**Tech Stack:** React + Zustand + TypeScript, Supabase Postgres (bash/psql tests in Docker), Deno edge functions.

**Spec:** `docs/superpowers/specs/2026-12-13-sale-payment-lock-design.md`

## Global Constraints

- No Claude or Anthropic credit in any commit. Commit only if the owner says so; the branch already holds about 99 uncommitted files, so `git add` by path only.
- Money 2 decimals (`formatMoney`/`roundMoney`, `numeric(14,2)`); no new books source (nothing new moves money).
- Permissions are enforced by `has_permission` in the database and `requirePermission` in edge functions, never a role name. A table with a policy needs its GRANT.
- Screens use shared components (`Input`, `Switch`, `SearchableDropdown`, `Loader`); no raw controls.
- Short plain UI text, no emojis.
- New migrations start at `20261231046` and are never pushed to live by this plan.

DB test commands used below:
`C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh` then `C=supabase_db_isms-seedtest bash <test file>`; each test ends with 0 `FAIL` lines. App: `npm run lint && npm test`.

## Review Focus

1. Customer pays after the till stopped waiting: the till is unlocked and the payment is offered in the received list (Task 5).
2. Save pressed twice, or retried after a dropped reply: one sale, one approval used (Tasks 3, 5).
3. A promotion code or points change while the customer is paying: the discount is held when the lock starts, so the paid total can't move (Task 5).
4. Sign-out, shift change or app killed with a paid unsaved sale: it is still there for whoever opens that branch's till (Task 5).
5. Manager never answers: the request expires after 10 minutes and the till unlocks (Tasks 3, 6).

---

### Task 1: Prompts only for sales

**Files:**
- Create: `supabase/migrations/20261231046_payment_permissions.sql`, `supabase/tests/payments/prompt_permission_test.sh`
- Modify: `src/utils/permissions.ts`, `src/utils/screens.ts:47`, `src/utils/shortcuts.ts` (entries targeting `prompt`), `src/app/TopBar.tsx:63,220-237`, `src/features/PaymentPromptView.tsx` (`usePromptProviders`), `src/features/customers/sheets/PaySheet.tsx:51,156`, `supabase/functions/{mpesa,airtel,card}-payments/index.ts`

**Interfaces:**
- Produces: permission codes `payments.prompt_debt` ("Send payment prompts for debts and deposits") and `payments.approve_code` ("Approve typed M-Pesa and Airtel codes"), category `Expenses & Payments`, default for Manager (and Admin); Owner has all.

- [ ] **Step 1: Failing test** `prompt_permission_test.sh` (source `../promotions/lib.sh`):
```bash
q(){ sql "select public.fn_user_has_permission('b1000000-0000-0000-0000-000000000000','${UID_OF[$1]}',ARRAY['$2'])"; }
eq "manager prompts for debts"   "$(q mgr payments.prompt_debt)"  "t"
eq "manager approves codes"      "$(q mgr payments.approve_code)" "t"
eq "cashier can't prompt a debt" "$(q cash payments.prompt_debt)" "f"
eq "cashier can't approve"       "$(q cash payments.approve_code)" "f"
```
- [ ] **Step 2:** Run it: the two manager lines FAIL.
- [ ] **Step 3:** Migration appends both codes to the `Manager` (and `Admin` if present) rows of `public.role_default_permissions`, without duplicates. Add both to `permissions.ts` (type, `ALL_PERMISSIONS`, `SYSTEM_ROLES`); `npm test` compares the lists.
- [ ] **Step 4:** Edge functions, on `request` in mpesa and airtel: `forTill === true` needs `payments.mpesa` / `payments.airtel` as today; otherwise `payments.prompt_debt`. In card-payments `charge`, `purpose === "payment" && phones` needs `payments.prompt_debt`. A `saleId` request (not till, not website) counts as non-till.
- [ ] **Step 5:** App: delete the header button and its `usePromptProviders` use in `TopBar`. The `prompt` screen, its shortcuts, search entry and tour step use `['payments.prompt_debt']`. `usePromptProviders()` filters by `payments.prompt_debt` plus the method being on. PaySheet's button follows it. `TillPromptPanel` is unchanged.
- [ ] **Step 6:** Run the DB test, `supabase/tests/permissions/permissions_test.sh`, lint and `npm test`: all pass.

### Task 2: Remove Quick Sale

**Files:**
- Delete: `src/features/QuickSaleView.tsx`
- Modify: `ScreenRouter.tsx:69`, `Sidebar.tsx:48`, `navConfig.ts:65`, `tour.ts:44`, `mobileNav.ts:13-60`, `screens.ts:42`, `shortcuts.ts` (every `scope: "sell"` row, its go-to key, "quick sale" keywords), `uiStore.ts:58-59`, `ShortcutTable.tsx:143`
- Test: `src/test/runTests.ts`

- [ ] **Step 1: Failing test:** `arrangeMobileNav` for a Cashier never returns `'sell'` and puts `'pos'` in the middle slot; `SHORTCUTS.every(s => s.scope !== 'sell')`. A saved layout containing `'sell'` comes back with `'pos'` once, not twice.
- [ ] **Step 2:** `npm test`: FAIL.
- [ ] **Step 3:** Remove the screen; map a stored or linked `'sell'` to `'pos'`. Existing "Add a customer" and "Receipt" actions stay in Sales Log.
- [ ] **Step 4:** `npm run lint && npm test` pass; `grep -rnE "QuickSale|'sell'" src` shows only the `'sell'` to `'pos'` mapping.

### Task 3: Proof of a mobile money sale (database)

**Files:**
- Create: `supabase/migrations/20261231044_sale_code_proof.sql`, `supabase/tests/sales/code_proof_test.sh`

**Interfaces:**
- Consumes: `payments.approve_code`.
- Produces:
  - `transactions.code_proof text` in (`matched`,`approved`,`manager`,`offline`,`unverifiable`), NULL for other methods; `transactions.code_approved_by text`.
  - table `sale_code_approvals(id, business_id, method, code, amount numeric(14,2), requested_by, requested_by_name, status in pending|approved|rejected|cancelled|used, decided_by, decided_by_name, decided_at, expires_at, sale_id, created_at)`; SELECT for the requester and approvers, GRANT SELECT to authenticated, no client writes, in the realtime publication.
  - `request_sale_code_approval(p_business_id uuid, p_method text, p_code text, p_amount numeric) returns uuid` (needs `pos.create_sale`; `expires_at = now() + 10 minutes`; repeat for the same pending code returns the same id; one ringing notification per active holder of `payments.approve_code`, `action_target 'sales'`, payload `{approvalId}`).
  - `decide_sale_code_approval(p_id uuid, p_approve boolean) returns text` (needs `payments.approve_code`; returns the final status; an expired or decided request raises).
  - `cancel_sale_code_approval(p_id uuid) returns void` (requester only).
  - `record_till_sale` reads `p_sale->>'offline'`.

- [ ] **Step 1: Failing test** (helpers as `payment_proof_test.sh`; first insert one non-"Till prompt" `mpesa_till_payments` row so the feed exists):
  - invented code by cashier: error has `Ask a manager`; stock, money balance and sale count unchanged
  - code of a waiting till payment covering the total: saved, `code_proof='matched'`
  - request, then `mgr` approves, then same code saves: `approved`, `code_approved_by` = manager's name, approval `used`
  - that approval can't pay a second sale, a larger total, or another code
  - cashier cannot call `decide_sale_code_approval`; rejected and expired requests do not let the sale save
  - `mgr` saves an unmatched code directly: `manager`
  - `offline: true`: saved as `offline`, approvers notified
  - no feed rows in 60 days: saved as `unverifiable`
  - same `reference_id` sent twice: one sale
  - approved sale: debits = credits, M-Pesa balance up by exactly the total
- [ ] **Step 2:** Run: FAIL (functions missing).
- [ ] **Step 3:** Write the migration. Keep `fn_sale_needs_payment_ref` deciding when proof is needed (it sees `current_user`): it sets `NEW.code_proof := 'pending'` then, else NULL. A second `SECURITY DEFINER` BEFORE INSERT trigger `trg_sale_payment_proof` resolves `pending` in this order, else raises `Payment not received yet. Ask a manager to approve this code.`:
  1. matched: M-Pesa: till payment with that `trans_id`, status unclaimed/under_review/partial, `amount - allocated >= final_total`; or a Completed `mpesa_transactions` receipt or successful unattached `card_payments` reference equal to the code and covering it. Airtel: Completed `airtel_transactions` (`airtel_money_id` or `reference`), no sale yet, covering it.
  2. approved: an `approved` row for business, method, code, amount >= final_total; mark `used`, set `sale_id`.
  3. manager: caller has `payments.approve_code`.
  4. offline: `current_setting('isms.offline_sale', true) = 'on'`; notify approvers.
  5. unverifiable: that provider has no confirmation for the business in 60 days (M-Pesa: the `v_feed` test in `sale_payment_status`; Airtel: no Completed `airtel_transactions`).
  `record_till_sale`: redefine from its latest definition, adding only the `set_config('isms.offline_sale', ...)` line. Extend `sale_payment_status` rows with `proof` and `approvedBy`.
- [ ] **Step 4:** Run the new test, then `payment_proof_test.sh`, `money_integrity_test.sh`, `till_prompt_test.sh`, `till_sale_link_test.sh`, `paystack_mpesa_test.sh`. Fix only fixtures that relied on an unproven code.

### Task 4: Freeze saved sales (database)

**Files:**
- Create: `supabase/migrations/20261231045_saved_sale_fixed.sql`, `supabase/tests/sales/saved_sale_fixed_test.sh`

**Interfaces:**
- Produces: triggers raising `A saved sale can't be changed. Use Edit or Refund in Sales Log.`

- [ ] **Step 1: Failing test:** as `cash` and as `mgr`, each of these errors with that text on a Cash sale: change `payment_method`, `total`, `discount`, `tax`, `final_total`, `amount_paid`, `wallet_applied`, `code_proof`; set `deleted_at`; update or delete a `transaction_items` row. These still work: set `customer_id` through the attach-customer RPC, set `rider_id`, `create_credit_note` (debits = credits, balance moves by the refund).
- [ ] **Step 2:** Run: FAIL (updates succeed).
- [ ] **Step 3:** Non-definer BEFORE UPDATE (and BEFORE UPDATE/DELETE on items) triggers that raise only when `current_user = 'authenticated'`, so server functions keep working. If a `SECURITY INVOKER` function trips it, make that function definer with its own `assert_permission`.
- [ ] **Step 4:** Run the whole DB suite (`bash scripts/run-db-tests.sh`); update tests that removed sales directly. Delete the unused `TransactionRepository.delete`.

### Task 5: Lock the till

**Files:**
- Create: `src/utils/payLock.ts`
- Modify: `src/stores/cartStore.ts`, `src/features/POSView.tsx`, `src/components/payments/TillPromptPanel.tsx`, `src/components/payments/PaymentCodeField.tsx`
- Test: `src/test/runTests.ts`

**Interfaces:**
- Produces:
```ts
export interface PayLock {
  stage: 'waiting' | 'paid';
  via: 'prompt' | 'approval' | 'received' | 'card';
  method: PaymentMethod; code: string; amount: number; started: number;
  referenceId: string;                       // reused by every Save retry
  promptProvider?: PromptProvider; promptId?: string; approvalId?: string;
  promoHold?: { redemptionId: string; code?: string; discount: number };
  points?: { redemptionId: string; points: number; value: number };
  card?: CardChargeResult;
}
// cartStore
payLock: PayLock | null;
setPayLock(lock: PayLock | null, extras?: Record<string, unknown>): void;  // persists cart, customer, quote, extras per branch
```
- `checkout` takes the reference id from `payLock` when set.

- [ ] **Step 1: Failing tests:** with a lock set, `addToCart`, `removeFromCart`, `updateCartQty`, `updateCartDiscount`, `clearCart`, `resumeHeld`, `loadQuote` leave the cart unchanged and `holdSale()` returns null; `selectCustomer` works only when the total is unchanged; after `clearCart` on branch change and switching back, cart and lock are restored; a reload restores both; `setPayLock(null)` releases.
- [ ] **Step 2:** `npm test`: FAIL.
- [ ] **Step 3:** Implement in the store (storage key `isms_paylock_<branchId>`; sign-out must not remove it).
- [ ] **Step 4:** POS: set `waiting` when a prompt is sent; hold the promo code and points at that moment and release both on unlock; `paid` when the prompt completes, a card is charged, or a received payment is used. A received payment needs a second tap, "Use this payment". While locked disable method buttons, code box, cart and discount controls, delivery, Hold, held list and shortcuts; show "Waiting for payment" or "Paid. Save the sale." Only Save stays when paid. Replace `paidCard` with the lock.
- [ ] **Step 5:** `TillPromptPanel` follows `promptId` from the lock after a reload and offers no second send while waiting. Failed, or unanswered after `GIVE_UP_MS` / `PAYSTACK_PROMPT_MS`, releases the lock.
- [ ] **Step 6:** `npm run lint && npm test`; then `npm run dev` (test DB) and check in the browser: paid prompt then Hold/method/edit all refused; reload keeps it; double-click Save makes one sale; late payment appears in the received list.

### Task 6: Ask the manager (app)

**Files:**
- Create: `src/services/codeApproval.ts`, `src/components/payments/CodeApprovals.tsx`
- Modify: `PaymentCodeField.tsx`, `POSView.tsx`, `App.tsx`, `src/services/supabaseService.ts` (`recordTillSale` sends `offline`), `src/stores/transactionStore.ts` (queued sales set it), `src/types.ts` (`Transaction.queuedOffline`), `src/features/SalesView.tsx`
- Test: `src/test/runTests.ts`

**Interfaces:**
- Produces: `askApproval(businessId, method, code, amount): Promise<string>`, `decideApproval(id, approve): Promise<string>`, `cancelApproval(id): Promise<void>`, `approvalState(row, now): 'pending'|'approved'|'rejected'|'expired'|'cancelled'|'used'`.

- [ ] **Step 1: Failing test:** `approvalState` returns `expired` for a pending row past `expires_at`, and the stored status otherwise; a queued sale is sent with `offline: true`, an online one without.
- [ ] **Step 2:** `npm test`: FAIL.
- [ ] **Step 3:** Till: when the code matches nothing and the user lacks `payments.approve_code`, the Save button reads "Ask manager" (online only); it sets the lock (`via: 'approval'`), follows the row by realtime with a 5 s poll, shows Cancel. Approved: `paid`. Rejected, expired or cancelled: unlock and say which. Server's "Ask a manager" error on save leads to the same button.
- [ ] **Step 4:** `CodeApprovals`: mounted in `App`, only for `payments.approve_code`; shows each pending request (amount, code, method, cashier, branch) with Approve and Reject.
- [ ] **Step 5:** Sales Log: "Not confirmed" mark when status is `awaiting_confirmation` and proof is `approved`, `manager` or `offline`, with "Approved by <name>" in the sale detail.
- [ ] **Step 6:** Lint and tests; in the browser with two sessions: ask, approve, save; ask, reject; go offline, save, reconnect, manager is notified.

### Task 7: Documents and finishing list

**Files:**
- Modify: `documentation/current/02-user-guide.md`, `03-administration-guide.md`, `README.md` if it mentions Quick Sale or prompts, `docs/TO_FINISH.md`, `documentation/public/` where the grep hits.

- [ ] **Step 1:** `grep -rniE "quick sale|payment prompt|m-pesa code" documentation README.md`; rewrite each hit from the code; label as not yet released; update version line and date.
- [ ] **Step 2:** `python3 documentation/tools/generate_reference.py`, `build_current_pdf.py`, and `build_public_pdf.py` if public files changed.
- [ ] **Step 3:** Add to the top of `docs/TO_FINISH.md`: `scripts/db-push.sh` then `bash scripts/check-live-grants.sh`; deploy `mpesa-payments`, `airtel-payments`, `card-payments`; release and update every till (old versions can't save unproven codes); **You:** send KSh 1 to the till and see it arrive under Paid to the till (without it, codes are saved "unverifiable" and need no approval); try one approval from your phone.
