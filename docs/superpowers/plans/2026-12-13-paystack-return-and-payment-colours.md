# Paystack return, Refresh payment and payment colours: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People who pay Denso on Paystack's page come back by themselves and always see the real result.

**Architecture:** The server builds the return address for each place (web, android, desktop). The app
keeps a small note of the open payment on the device; on load or focus an app-level sheet reads it, asks
the server, and shows the result. One function decides a company's payment colour and label.

**Tech Stack:** React, Supabase edge functions (Deno), Postgres, Capacitor 8 (Java plugin), Tauri 2.

**Spec:** `docs/superpowers/specs/2026-12-13-paystack-return-and-payment-colours-design.md`

## Global Constraints

- Branch `paystack-return` (worktree `../ISMS-paystack-return`); migration `20261231053_payment_return.sql`
  (050-052 belong to `sale-payment-lock`). No Claude credit in commits. Nothing goes live.
- On-screen explanations: 8 words or fewer. Shared components only. Money through `formatMoney`.
- Paid or failed comes only from the server, never from the return address.
- Old apps send no `place` and keep today's behaviour.

## Found while planning

Paystack's verify answers `abandoned` while its page is still open. `platform-pay/settle.ts` counts that
as failed, so a waiting card payment can be closed seconds after the page opens. The shop side already
waits 30 minutes (`card-payments/settle.ts`). Task 1 fixes it.

## Review Focus

1. Page still open or first card declined: stays waiting, with the decline reason (Task 1).
2. Paid, then Cancel address opened: shows paid, because Paystack is asked first (Task 5).
3. Another person or branch opens the app: no sheet, note kept (Task 3).
4. Return address already has `?` or `#`, or is another site (Task 2).
5. No internet on return: "Can't check yet", note kept, Refresh works (Task 5).

---

### Task 1: An open Paystack page is waiting, not failed

**Files:** Modify `supabase/functions/platform-pay/settle.ts`; Test `supabase/tests/functions/platform_settle_test.ts`

**Produces:** `verifyOutcome(data: {status?, gateway_response?, message?}, channel: string, ageMs: number): { outcome: "success"|"failed"|"pending"; reason: string | null }`.
`settlePlatformReference` uses it (also select `created_at`) and returns the reason with `pending`.

- [ ] Failing tests: card `abandoned` at 1 min -> pending, reason null when Paystack says "The transaction was not completed"; with `gateway_response: "Declined"` -> pending, "Declined"; card at 31 min -> failed; mpesa `abandoned` -> failed at any age; `failed` -> failed; `success` -> success.
- [ ] Run `deno test -A --no-config supabase/tests/functions/platform_settle_test.ts`: fails on the missing export.
- [ ] Implement; run again: all pass. Commit.

### Task 2: Return addresses from the server

**Files:** Create `supabase/functions/platform-pay/returnAddress.ts`; Modify `platform-pay/index.ts` (replace `safeCallback`); Test `supabase/tests/functions/pay_return_test.ts`

**Produces:** `returnAddresses(a: { place: unknown; origin: string | null; returnUrl: unknown; appUrl: string | null }): { callback?: string; cancel?: string }`

| place | callback | cancel |
|---|---|---|
| `web`, same origin | returnUrl without hash, plus `pay_back=done` | plus `pay_back=cancelled` |
| `android`, `desktop` | `<appUrl>/pay-return?to=<place>&pay_back=done` | same with `cancelled` |
| none (old app) | returnUrl as today | none |
| other origin, bad protocol, no app_url | none | none |

- [ ] Failing tests for each row, plus an address that already has a query and a hash.
- [ ] Implement. `start` reads `platform_settings.app_url` (only for android/desktop), sends `callback_url` and `metadata.cancel_action`.
- [ ] Tests pass; `deno check supabase/functions/platform-pay/index.ts`. Commit.

### Task 3: The note and payment state helpers (app)

**Files:** Create `src/utils/payReturn.ts`, `src/utils/paymentState.ts`; Test `src/test/payReturnTests.ts` (registered in `runTests.ts`)

**Produces:**
```ts
export type PayPlace = 'web' | 'android' | 'desktop';
export interface PayNote { reference: string; userId: string; businessId: string | null; tab: string; section: string | null; at: number }
export function payPlace(): PayPlace;
export function savePayNote(n: PayNote): void;
export function readPayNote(userId: string, businessId: string | null, now?: number): PayNote | null; // null for another person/branch; older than 24 h is removed
export function clearPayNote(reference: string): void;       // only when it is that reference
export function cleanReturnUrl(href: string): { href: string; back: 'done' | 'cancelled' | null }; // drops pay_back, reference, trxref
export function takeCancelled(): boolean;                    // once, from the address at load
export function setPaySection(s: string | null): void; export function paySection(): string | null;
export function holdCheckout(): () => void; export function checkoutOpen(): boolean;
// paymentState.ts
export function paymentState(c: { status: string; periodEnd?: string | null; cycle?: string | null; archived?: boolean }, now?: number): { tone: 'green' | 'amber' | 'red' | 'blue' | 'grey'; label: string };
```
- [ ] Failing tests: right person and branch; 24 h + 1 ms gone; clear with another reference keeps it; URL cleaning keeps other parameters (`reference`/`trxref` dropped only beside `pay_back`); states: active 8 days green "Paid", 7 days amber "Due soon", manual green "Free", one_time green with a near date, grace amber, awaiting_payment red, read_only red, trial blue, suspended grey, archived grey "Deleted".
- [ ] `npx tsx src/test/runTests.ts`: fail, implement, pass. Commit.

### Task 4: Opening Paystack and coming back

**Files:** Create `src/core/native/payPage.ts`, `src/app/PayReturnPage.tsx`, `android/.../PayPagePlugin.java`; Modify `src/main.tsx`, `MainActivity.java`, `AndroidManifest.xml`, `strings.xml`, `android/app/build.gradle`, `scripts/apply-channel.mjs`, `src-tauri/src/lib.rs`, `public/_headers`

**Produces:** `openPayPage(url: string): Promise<void>`, `comeBack(): void`.
- Web: `location.assign`. Android: plugin `PayPage.open({url})` opens a Custom Tab, `PayPage.close()` starts MainActivity (`CLEAR_TOP | SINGLE_TOP`), which closes the tab above it. Desktop: `open_url`, and new command `focus_window` (unminimise, show, focus, request attention).
- `/pay-return` renders `PayReturnPage` instead of `App`. Android: goes to `denso://pay?pay_back=...` and shows **Back to Denso**; desktop: "Go back to the Denso app." Scheme `denso`, `denso-test` on the test system. `Cache-Control: no-store`.

- [ ] Failing test in `payReturnTests.ts`: `appLink(search, test)` gives `denso://pay?pay_back=cancelled`, `denso-test://...`, and ignores any other value.
- [ ] Implement. `npm run lint`; `cargo check` in `src-tauri`; `./gradlew :app:compileDebugJavaWithJavac`; `node scripts/apply-channel.mjs test` in a throwaway copy changes the scheme. Commit.

### Task 5: Database, checkout and result sheet

**Files:** Create `supabase/migrations/20261231053_payment_return.sql`, `src/components/checkout/PayResultCard.tsx`, `src/components/checkout/PaymentResultSheet.tsx`; Modify `usePlatformCheckout.ts`, `CheckoutPanel.tsx`, `BusinessScreen.tsx`, `App.tsx`; Test `supabase/tests/saas/payment_return_test.sh`

**Migration:** `my_platform_attempt` also returns `charge` (`fn_platform_charge_view`). `my_workspaces` rows get `billing: {status, period_end, cycle}` when `fn_platform_is_owner(tenant)`, else null.

**Behaviour:**
- `start` sends `place`, saves the note for card payments, then `openPayPage`. Paid/failed/cancelled clears the note and calls `comeBack()`.
- `cancelled` from the app link or address runs `cancel` (Paystack asked first).
- `PayResultCard({ kind, amount, text, children })`, kinds `paid | failed | cancelled | waiting | offline`, colours as the spec's table.
- "I have paid" -> **Refresh payment** (amber, `RefreshCw`). `OVERDUE_TEXT` = 'Time is up. Paid? Tap "Refresh payment".'
- `PaymentResultSheet` at the top of `App`: on user/branch ready and on focus, when no checkout is open, read the note, go to its tab and section, ask `platform-pay status`, then `my_platform_attempt`. Waiting uses `usePlatformCheckout.resume`. Try again shows `CheckoutPanel` with the charge. Paid reloads the plan.

- [ ] Failing database test: owner's attempt carries its charge; a stranger gets "Unknown payment."; `my_workspaces` billing for the owner, null for a cashier; anon denied.
- [ ] Write the migration, run on the test database container: passes.
- [ ] Implement the app part; `npm run lint`, `npm test`. Commit.

### Task 6: Payment colours everywhere

**Files:** Modify `src/features/console/common.tsx` (StatusPill uses `paymentState`), its callers, `WorkspaceSwitcher.tsx`, `src/services/team.ts`, `src/types.ts`

- [ ] `StatusPill` props: `status, periodEnd?, cycle?, archived?`. Callers pass dates where they have them; the switcher shows it only when `billing` is set.
- [ ] `npm run lint`, `npm test`. Commit.

### Task 7: See it working, documents, To finish

- [ ] Run the app in a browser with a mocked server: waiting, paid, failed, cancelled, offline, phone and desktop width; screenshots looked at.
- [ ] Update `documentation/current/01`, `02`, `03`, `04`, `documentation/public/06`, regenerate tables if changed, rebuild both PDF sets.
- [ ] `docs/TO_FINISH.md` item: merge, ship, deploy `platform-pay`, `payment-sweep`, `platform-webhook`, then the owner's checks on web, phone and computer.
- [ ] Full checks, whole-branch review, commit.
