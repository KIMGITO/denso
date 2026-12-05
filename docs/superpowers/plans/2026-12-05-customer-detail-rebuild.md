# Customer Detail Rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the tabbed customer detail pane with a read-only page whose actions open bottom sheets, at every screen size, and split `CustomersView.tsx` into `src/features/customers/`.

**Architecture:** Pure helpers (timeline, balances) are tested in the node test runner. Data loading moves into one hook. The page is a set of small read-only sections. Each money/message/edit action is a `FormSheet` that calls the **same** store/service functions with the **same** arguments as today. `CustomersView.tsx` keeps only the list/detail split, Add customer and Duplicates.

**Tech Stack:** React + TypeScript (strict), Tailwind, zustand stores, `tsx` test runner (`npm test`), `npm run lint` (= `tsc --noEmit`).

**Spec:** `docs/superpowers/specs/2026-12-05-customer-detail-design.md`

## Global Constraints

- Money always has 2 decimals: `formatMoney`/`formatCurrency`/`roundMoney` from `src/utils/money.ts`. Never use `toFixed`, `Math.round` or `toLocaleString` on an amount.
- Quantities have at most 1 decimal (`QTY_DECIMALS`).
- Shared components only: `SearchableDropdown` (never `<select>`), `NumberInput`, `TextInput` (`Input.tsx`), `Switch`, `Checkbox`, `Segmented`/`ChoiceGrid`/`FilterChips`, `FormSheet` + `Field` + `primaryBtn`/`secondaryBtn`/`dangerBtn`.
- No DB, RPC or permission changes. Money calls keep their idempotency keys (`pay-`, `dep-`, `spend-`, `debt-` + `Date.now()`) and their `runMoney` toast/banner text.
- Values used today inside `CustomersView` (`payMethods`, `promptProviders`, `openPaymentPrompt`, `pointsOn`, `canInvoice`, `canDeleteCustomers`, `canEraseCustomers`, `canAdjustPoints`, `shopName`, `zones`, `currentEmployee`) are read in the new component from the same store/hook calls `CustomersView` uses now. Never pass them through more than one level.
- Text scale: no text below 12px (`text-xs`). Muted text is never bold. One card class: `rounded-2xl bg-app-card ring-1 ring-app-border p-4`.
- Copy style: short plain words, no sparkles/gradients/tiny caps, no emojis.
- Commits: no Claude attribution lines (owner rule). Commit messages use `feat:`/`fix:`/`refactor:` types.

## Review Focus

1. **A customer with no phone or email.** Call is disabled (not a dead `tel:` link). In the Message sheet, WhatsApp/Email are disabled with a reason. Test: `quickActionState` in Task 1.
2. **Paying more than is owed, or using more than the wallet holds.** The sheet blocks Save and says why, as today. Test: `payBlockReason` in Task 1.
3. **Negative or fractional-cent balances from the DB** (e.g. `1250.5`, `-0.004`). The bar shows `KSh 1,250.50` and `KSh 0.00`, never `-0.00`. Test: `balanceSummary` in Task 1.
4. **Switching customer while a sheet is open** (search jump, branch change). The sheet closes and no money call runs against the new customer. Check: Task 4 step "close sheets on customer change".
5. **Timeline with the same movement in both the ledger and debt payments.** It shows once, not twice (today History and Ledger double up). Test: `buildTimeline` dedupe in Task 1.

---

### Task 1: Pure helpers (timeline, balances, action rules)

**Files:**
- Create: `src/features/customers/customerTimeline.ts`
- Create: `src/features/customers/customerSummary.ts`
- Create: `src/test/customerDetailTests.ts`
- Modify: `src/test/runTests.ts` (import + call `runCustomerDetailTests(runTest)` next to `runNavGroupTests`)

**Interfaces:**
- Produces:
  - `type TimelineKind = 'sale' | 'payment' | 'wallet'`
  - `interface TimelineEvent { id: string; kind: TimelineKind; at: string; title: string; subtitle?: string; amount: number; sign: '+' | '-' | ''; tone: 'red' | 'green' | 'amber' | 'neutral'; statusLabel?: string; sale?: Transaction; ref?: string }`
  - `buildTimeline(input: { customerId: string; transactions: Transaction[]; debtPayments: DebtPayment[]; ledger: CustomerLedgerEntry[] }): TimelineEvent[]`, newest first
  - `filterTimeline(events: TimelineEvent[], kind: 'all' | TimelineKind, range: 'all' | '7days' | '30days', now: Date): TimelineEvent[]`
  - `balanceSummary(c: Customer): { owes: number; wallet: number; points: number; owesText: string; walletText: string }`, with texts from `formatMoney`
  - `quickActionState(c: Customer): { call: boolean; whatsapp: boolean; email: boolean }`
  - `type PayMode = 'pay' | 'topup' | 'use' | 'add'`
  - `payBlockReason(mode: PayMode, amount: number, owes: number, wallet: number): string | null`

- [ ] **Step 1: Write the failing tests** in `src/test/customerDetailTests.ts` (same `Run`/`eq` style as `navGroupTests.ts`):
  - `balanceSummary({debtBalance:1250.5, walletBalance:-0.004, loyaltyPoints:12})` gives `owes 1250.5`, `owesText 'KSh 1,250.50'`, `wallet 0`, `walletText 'KSh 0.00'`.
  - `quickActionState({phone:'', email: NO_EMAIL_PLACEHOLDER})` gives all three `false`. With `phone:'0712345678'` it gives `call:true, whatsapp:true, email:false`.
  - `payBlockReason('pay', 0, 100, 0)` gives `'Enter an amount.'`. `('pay', 150, 100, 0)` gives `'That is more than they owe.'`. `('pay', 50, 0, 0)` gives `'They owe nothing.'`. `('use', 50, 0, 20)` gives `'The wallet has less than this.'`. `('topup', 50, 0, 0)` and `('add', 50, 0, 0)` give `null`.
  - `buildTimeline` with one sale (customerId match), one sale for another customer, one debt payment (id `dp1`), and a ledger `debt_payment` row whose `reference` is `dp1`: 3 events, newest first, the payment only once.
  - `filterTimeline(events, 'sale', '7days', now)` keeps only sales from the last 7 days.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL (modules not found).
- [ ] **Step 3: Implement** both files. Move the event-building logic from `CustomersView.tsx` lines 447-647 (`historyEvents`, `filteredHistoryEvents`) and the ledger type→label/colour switch (lines 2022-2100) into `buildTimeline`. Ledger rows that mirror a debt payment (same reference/id) are dropped. The `paymentStatusStyle` class strings become `tone`. Before writing the dedupe, read `CustomerLedgerEntry` in `src/types` to confirm the field that links a ledger row to its payment. If no such field exists, dedupe on `type==='debt_payment'` + same amount + timestamp within 5 s.
- [ ] **Step 4: Run** `npm test`. Expected: the new tests PASS and no other test changes.
- [ ] **Step 5: Commit** `refactor: customer timeline and balance helpers`

### Task 2: Data hook

**Files:**
- Create: `src/features/customers/useCustomerDetail.ts`
- Modify: `src/features/CustomersView.tsx` (delete the moved effects/state: ledger, debt payments, invoices, `historySearch`, history filter/range state)

**Interfaces:**
- Consumes: `buildTimeline`, `filterTimeline` (Task 1).
- Produces: `useCustomerDetail(customerId: string | null): { customer: Customer | undefined; timeline: TimelineEvent[]; timelineState: 'loading' | 'ready'; invoices: CustomerInvoice[]; invoicesState: 'loading' | 'ready' | 'error'; invoicesError: string; reload: () => void; reloadInvoices: () => void }`

- [ ] **Step 1: Implement.** Use the same calls as today: `SupabaseService.fetchCustomerLedger`, `SupabaseService.fetchDebtPayments`, `listInvoices`. Load on `customerId` change (not on tab change; there are no tabs). Discard results that arrive after the id changed (compare against a ref).
- [ ] **Step 2: Run** `npm run lint`. Expected: no errors. (`CustomersView` still compiles because it now reads from the hook.)
- [ ] **Step 3: Commit** `refactor: load customer detail data in one hook`

### Task 3: Action sheets

**Files:**
- Create: `src/features/customers/sheets/PaySheet.tsx`
- Create: `src/features/customers/sheets/MessageSheet.tsx`
- Create: `src/features/customers/sheets/EditCustomerSheet.tsx`
- Create: `src/features/customers/sheets/messageTemplates.ts`
- Modify: `src/test/customerDetailTests.ts`

**Interfaces:**
- Consumes: `payBlockReason`, `PayMode`, `balanceSummary`, `quickActionState` (Task 1).
- Produces:
  - `<PaySheet customer initialMode={PayMode} onClose onDone={(banner: string) => void} />`
  - `<MessageSheet customer shopName onClose />`
  - `<EditCustomerSheet customer onClose />`
  - `messageTemplates(c: Customer, shopName: string, pointsOn: boolean, debtBreakdown: string): { label: string; text: string }[]`

- [ ] **Step 1: Write failing tests** for `messageTemplates`. Owes 0, wallet 0, points off gives only `['Thank you']`. Owes 500 gives labels starting `['Payment reminder', 'What they owe, item by item', 'Thank you']`. The reminder text contains `KSh 500.00`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement `messageTemplates`.** Copy the texts from `CustomersView.tsx` 2614-2662 word for word. Move `getDebtBreakdownMessage` (line 918) into the same file as `debtBreakdownText(c, transactions, formatMoney)`.
- [ ] **Step 4: Implement `PaySheet`.**
  - Layout: a `Segmented` over the 4 modes (Pay debt / Top up / Use wallet / Add to debt), then a `NumberInput` amount and a `ChoiceGrid` for the method (only in mode `pay`, using `payMethods`).
  - Hints: a "Pay all KSh x" link in mode `pay`, and the payment-prompt link when `promptProviders.length`.
  - Note box: `TextInput`.
  - Footer: one `primaryBtn` whose label follows the mode, disabled with the `payBlockReason` text shown under it.
  - Calls: `payCustomerDebt` / `depositCustomerWallet` / `spendCustomerWallet` / `adjustCustomerDebt(...,'add',...)` with the exact arguments from `CustomersView.tsx` 1608-1795.
  - Move `runMoney` (line 993) into the sheet or `src/features/customers/runMoney.ts`.
  - On success: call `onDone(banner)` and close.
- [ ] **Step 5: Implement `MessageSheet`.** Show the templates as `FilterChips` or plain chips at 12px+. The textarea uses the shared multi-line style (`fieldClass` from `FormSheet`). WhatsApp/Email buttons are disabled per `quickActionState`, with a one-line reason ("No phone saved" / "No email saved").
- [ ] **Step 6: Implement `EditCustomerSheet`.**
  - Move the Profile form (lines 1803-1920): `CustomerDetailsFields`, `CustomerGroupFields`, points `NumberInput` (disabled without `canAdjustPoints`), tier `SearchableDropdown` with labels `Bronze`/`Silver`/`Gold`, notes textarea, and Save in the footer.
  - Keep the same `updateCustomer` payload, toasts and `playSfx('save')`.
  - The form state (`editDetails`, `editGroups`, `editTier`, `editPoints`, `editDescription`, `editErrors`) moves out of `CustomersView` into this sheet and is set up from `customer` on mount.
- [ ] **Step 7: Run** `npm test && npm run lint`. Expected: PASS, no errors.
- [ ] **Step 8: Commit** `feat: customer pay, message and edit sheets`

### Task 4: Read-only detail page

**Files:**
- Create: `src/features/customers/CustomerDetail.tsx` (page shell, layout, which sheet is open)
- Create: `src/features/customers/DetailTopBar.tsx` (sticky bar + ⋯ menu)
- Create: `src/features/customers/CustomerSummaryCard.tsx` (who + actions)
- Create: `src/features/customers/ActivitySection.tsx`
- Create: `src/features/customers/InvoicesSection.tsx`
- Create: `src/features/customers/DetailsSection.tsx`
- Modify: `src/features/CustomersView.tsx` (render `<CustomerDetail customerId onClose />` in place of lines 1261-2982; delete `activeDetailTab`, `openTab`, `successMsg`, the money/message/edit state)

**Interfaces:**
- Consumes: Tasks 1-3. Also the existing `InvoiceSheet`, `EmailDocumentSheet`, `CustomerRewards`, `CustomerReferralCard`, `CustomerRegularOrders`, `SwipeRow`, and `removeCustomer`/`erasePersonalDetails` (passed in as `onDelete(c)`/`onErase(c)` props so their confirm flows stay unchanged).
- Produces: `<CustomerDetail customerId: string; listCollapsed: boolean; onClose: () => void; onDelete: (c) => void; onErase: (c) => void; onOpenList: () => void />`
- `type OpenSheet = null | { kind: 'pay'; mode: PayMode } | { kind: 'message' } | { kind: 'edit' } | { kind: 'invoice' } | { kind: 'statement' }`

- [ ] **Step 1: `DetailTopBar`.**
  - Sticky `top-[env(safe-area-inset-top,0px)]`, h-14, shown at all sizes. Back arrow below lg, X at lg+.
  - Content: the name (truncate), then two compact figures `Owes KSh x` (red when > 0) and `Wallet KSh y`, from `balanceSummary`. Below `sm`, the figures sit on a second line under the name.
  - ⋯ menu: Edit, Email statement, Delete customer (`canDeleteCustomers`), Erase personal details (`canEraseCustomers`). The last two are red.
- [ ] **Step 2: `CustomerSummaryCard`.**
  - Who: avatar, tier pill, phone, account no., location, groups, notes (read only, clamp 3 lines with "More").
  - 4 equal buttons, each `min-h-11 text-[13px]`: Call (`tel:`; disabled when `!call`), Message, Pay (opens `pay` with mode `pay` when owes > 0, else `topup`), Invoice (opens `invoice` when owes > 0 and `canInvoice`, else scrolls to `InvoicesSection`).
  - Points tile only when `pointsOn`.
- [ ] **Step 3: `ActivitySection`.**
  - Heading "Activity". Shows the first 5 `TimelineEvent`s, then a "Show all (n)" button. Once expanded, show `FilterChips` (All / Sales / Payments / Wallet) and a `Segmented` (All time / 7 days / 30 days).
  - A sale row expands to its items as today (lines 2323-2400), with money via `formatMoney`.
  - Empty text: "No activity yet." Filtered empty: "Nothing matches these filters."
- [ ] **Step 4: `InvoicesSection`.** Move lines 2764-2967 as they are (the archive toggle, `SwipeRow`, hover buttons, swipe hint), with the heading at 14px and "Email statement" as a `secondaryBtn` in the heading row.
- [ ] **Step 5: `DetailsSection`.** A read-only list of customer type, payment terms, delivery frequency, service messages on/off, promotions on/off, points, tier and email, plus an "Edit" `secondaryBtn` that opens `edit`.
- [ ] **Step 6: `CustomerDetail` layout.**
  - Below lg, one column: TopBar, SummaryCard, Activity, Invoices, Rewards/Referral/RegularOrders, Details.
  - At lg+: `grid lg:grid-cols-[minmax(0,1fr)_20rem] gap-4`. Left column: Summary, Activity, Invoices. Right column: Details, Rewards, Referral, RegularOrders.
  - Every section uses the one card class. Bottom padding is `pb-nav`.
- [ ] **Step 7: Close sheets on customer change.** In `CustomerDetail`, set `openSheet` to `null` in an effect keyed on `customerId`. `PaySheet` reads `customer.id` from its props at click time, never from a stale closure.
- [ ] **Step 8: Keep search jumps.** The existing `searchTarget` handling (lines 703-770) used to switch tabs. It now scrolls instead: `ledger` and `history` targets scroll to `ActivitySection` (`id="customer-activity"`), and `invoice` targets scroll to `InvoicesSection` (`id="customer-invoices"`) and open that invoice.
- [ ] **Step 9: Run** `npm test && npm run lint`. Expected: PASS, no errors.
- [ ] **Step 10: Commit** `feat: read-only customer page with action sheets`

### Task 5: Move the list, remove dead filters, apply the rules check

**Files:**
- Create: `src/features/customers/CustomerList.tsx` (lines 1045-1242)
- Modify: `src/features/CustomersView.tsx`
- Modify: `src/test/customerDetailTests.ts`

- [ ] **Step 1: Write the failing rules test.** Read every `.tsx` file under `src/features/customers/` and assert none contains `<select`, `<input`, `<textarea` (except through `fieldClass` inside a shared wrapper), `toLocaleString(`, `toFixed(`, or `text-[10px]`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL until the list is moved and cleaned.
- [ ] **Step 3: Move the list** into `CustomerList.tsx`. The search box becomes `TextInput` with `icon={<Search/>}`. The points figure uses `Intl` integer formatting through a `formatCount` helper; if `src/utils` has none, add `formatCount(n: number): string` beside `formatMoney` (points are not money).
- [ ] **Step 4: Remove dead filters.** Delete `historySearch`. If `groupFilter` is never set anywhere except its own `useState`, delete it and its `groupMatcher` use, and change the empty text to "Try another search." Otherwise keep it and change nothing there.
- [ ] **Step 5: Run** `npm test && npm run lint`. Expected: PASS. `wc -l src/features/CustomersView.tsx` should be under 900.
- [ ] **Step 6: Commit** `refactor: customer list in its own file, dead filters removed`

### Task 6: Check at three sizes and record what's left

- [ ] **Step 1:** Run `npm run dev` (test DB). Open Customers at 375px, 768px and 1280px wide (browser device toolbar). For each, check:
  - the bar keeps the name, Owes and Wallet while scrolling;
  - nothing scrolls sideways;
  - all 4 action buttons fit on one line;
  - each sheet opens and closes;
  - Pay debt changes the bar figure, and the payment shows once in Activity.
- [ ] **Step 2:** On the test DB, record one debt payment and one wallet top-up from the new sheets. Then confirm the Payments screen balance and the books entry moved by the same amount, exactly as before (money rule 3; the RPCs are unchanged, so this only proves the sheet passes the right arguments).
- [ ] **Step 3:** Add a **To finish** entry at the top of `docs/TO_FINISH.md`. It must cover the phone check on a real Android device, then release through the usual ship/promote steps. Each step gets its command and what you should see.
- [ ] **Step 4: Commit** `docs: to finish steps for the customer page rebuild`
