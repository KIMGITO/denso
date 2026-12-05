# Navigation groups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put Home, Books, Customers, Inventory on the management phone bar, group the More page with sideways tabs, and make the desktop sidebar fold with a Recent row.

**Architecture:** One pure helper file (`src/utils/navGroups.ts`) decides which groups a person sees and what "Recent" holds. `MobileNav.tsx` and `Sidebar.tsx` only render its results. Bar order stays in `src/utils/mobileNav.ts`.

**Tech Stack:** React, TypeScript, Tailwind, motion/react. Tests: `npm test` (`src/test/runTests.ts`, `runTest(name, fn)` style).

**Spec:** `docs/superpowers/specs/2026-12-05-navigation-groups-design.md`

## Global Constraints

- Phone bar for Owner, Admin, Administrator, Manager: Home, Books (`finance`), Customers, Inventory, More. Missing permission: next screen in priority fills the slot.
- Cashier and Rider bars unchanged. No screens merged or removed; permissions, plan modules, shortcuts, aliases unchanged.
- Bar still holds at most `MAX_BOTTOM_TABS` (5) slots; Settings and About never on the bar.
- Fold state and Recent are per device in `localStorage`, every access in try/catch; page works if storage is empty.
- Shared components rule: no raw `<select>`; reuse existing sheet styles.
- No Co-Authored-By or "Generated with" lines in commits (owner memory rule).

## Review Focus

- Person can open only one group: no tab strip shown, list as today.
- Search text typed: results from all groups, tab ignored; clearing search returns to the chosen tab.
- Chosen tab's group disappears (permission change): fall back to the first remaining group.
- localStorage throws or holds junk JSON: sidebar renders with all groups open, empty Recent.
- Recent holds a screen the person can no longer open: it is not shown.

---

### Task 1: Management bar order

**Files:**
- Modify: `src/utils/mobileNav.ts` (`ROLE_PRIORITY` for Owner, Admin, Administrator, Manager)
- Test: `src/test/runTests.ts` (next to the existing `arrangeMobileNav` test, ~line 560)

**Interfaces:**
- Produces: `arrangeMobileNav(allowed, role)` unchanged signature.

- [ ] **Step 1: Write failing test** `runTest("Mobile bar: management roles get Home, Books, Customers, Inventory, More", ...)`. For each of Owner, Admin, Administrator, Manager with `allowed = ['home','sales','money','finance','inventory','customers','settings','profile']`, assert `primary` equals `['home','finance','customers','inventory','more']` and `overflow` contains `sales` and `money`. Second case, allowed without `finance`: assert `primary` equals `['home','money','customers','inventory','more']` (Payments & Expenses next in priority).
- [ ] **Step 2:** Run `npm test`. Expected: FAIL on the new test.
- [ ] **Step 3:** Change the four roles' priority to `['home','finance','customers','inventory','money','sales']`.
- [ ] **Step 4:** Run `npm test`. Expected: all pass, including the existing every-role bar test.
- [ ] **Step 5:** Commit `feat: management phone bar is Home, Books, Customers, Inventory`.

### Task 2: Grouping helpers

**Files:**
- Create: `src/utils/navGroups.ts`
- Test: `src/test/runTests.ts`

**Interfaces:**
- Produces:
  - `groupsFor(ids: string[]): ScreenGroup[]` — groups (in `SCREEN_GROUPS` order) that hold at least one of `ids`; ids without a screen count as `'You & the app'`.
  - `pickGroup(chosen: string | null, available: ScreenGroup[]): ScreenGroup | null` — `chosen` if available, else the first available, else null.
  - `pushRecent(recent: string[], id: string, max = 4): string[]` — `id` first, no duplicates, `home` never stored, cut to `max`.
  - `parseStored<T>(raw: string | null, fallback: T): T` — JSON parse that returns `fallback` on null or bad JSON.
- Consumes: `SCREEN_GROUPS`, `SCREEN_BY_ID`, `ScreenGroup` from `src/utils/screens.ts` (export `ScreenGroup` if not already).

- [ ] **Step 1: Write failing tests** `runTest("Nav groups: groupsFor, pickGroup, pushRecent, parseStored", ...)`: `groupsFor(['customers','inventory'])` equals `['Customers','Stock']`; `groupsFor([])` equals `[]`; `pickGroup('Money',['Selling'])` equals `'Selling'`; `pickGroup(null,[])` is null; `pushRecent(['a','b'],'b')` equals `['b','a']`; `pushRecent(['a'],'home')` equals `['a']`; `pushRecent(['1','2','3','4'],'5')` equals `['5','1','2','3']`; `parseStored('{bad',[])` equals `[]`; `parseStored(null,['x'])` equals `['x']`.
- [ ] **Step 2:** `npm test`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement the four functions in `src/utils/navGroups.ts`, pure, no React.
- [ ] **Step 4:** `npm test`. Expected: pass.
- [ ] **Step 5:** Commit `feat: nav grouping helpers`.

### Task 3: More page group tabs

**Files:**
- Modify: `src/app/MobileNav.tsx` (More sheet, rows/groups block ~lines 187-420)

**Interfaces:**
- Consumes: `groupsFor`, `pickGroup` (Task 2).

- [ ] **Step 1:** Add `const [moreGroup, setMoreGroup] = useState<ScreenGroup | null>(null)` inside the More sheet's owner (lift to `MobileNav` body so hooks stay unconditional). Compute `available = groupsFor(overflowTabs.map(t => t.id))` and `current = pickGroup(moreGroup, available)`.
- [ ] **Step 2:** Under the search box, render a strip when `available.length > 1` and `!query`: `role="tablist"`, `overflow-x-auto flex gap-2`, one `role="tab"` button per group (`aria-selected`, active = amber styling used by the existing active rows), `onPointerDown` stopPropagation like the search box.
- [ ] **Step 3:** Render only the `current` group's `<section>` when there is no query and a strip is shown; with a query, render all matching groups as today.
- [ ] **Step 4:** Run `npx tsc --noEmit` (expected: no errors) and `npm run dev`; in a phone-width window as Owner confirm: bar shows Home, Finance, Customers, Inventory, More; More shows the strip; typing in search lists across groups; clearing returns to the chosen tab.
- [ ] **Step 5:** Commit `feat: group tabs on the More page`.

### Task 4: Sidebar folding groups and Recent

**Files:**
- Modify: `src/app/Sidebar.tsx` (list block ~lines 395-490)

**Interfaces:**
- Consumes: `pushRecent`, `parseStored` (Task 2).
- localStorage keys: `isms.nav.folded` (`string[]` of folded group names), `isms.nav.recent` (`string[]` of screen ids).

- [ ] **Step 1:** Add state for `folded` and `recent`, loaded with `parseStored(localStorage.getItem(...), [])` inside try/catch; write back in try/catch on change.
- [ ] **Step 2:** Make the expanded group header a button (`aria-expanded`) that toggles the group in `folded`; skip rendering that group's screens while folded, except the active screen's group which is forced open when `activeTab` changes (remove it from `folded`).
- [ ] **Step 3:** On `activeTab` change call `pushRecent`; above the groups (expanded sidebar only) render a "Recent" block of up to 4 screens still passing `canOpenScreen`, excluding the active one.
- [ ] **Step 4:** Run `npx tsc --noEmit` (no errors) and `npm run dev` on a wide window: folding persists after reload; Recent fills as screens open; corrupt `isms.nav.folded` in devtools does not break the sidebar; collapsed 72px sidebar unchanged.
- [ ] **Step 5:** Run `npm test`; commit `feat: folding sidebar groups and Recent`.
