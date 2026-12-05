# Navigation: bottom bar, grouped More page, folding sidebar (short design)

Date: 2026-12-05. Status: awaiting owner approval.

## Why
Owners, admins and managers can open about 37 screens. Finding one is slow: Customers is
hidden in "More" on the phone, and "More" and the desktop sidebar are long flat lists.

## Goals
- Owner, Admin, Administrator and Manager phone bar: Home, Books (the `finance` screen, Finance +
  Accounting), Customers, Inventory, then More. If a person cannot open one of them, the next
  screen in their priority fills the slot.
- More page: a horizontal strip of group tabs; each tab shows that group's screens as tiles. Search stays.
- Desktop/tablet sidebar: groups fold, the group holding the open screen opens itself, and a
  "Recent" row shows the last few screens.
- Phone and desktop read one shared grouping (`SCREEN_GROUPS` / `SCREENS` in `src/utils/screens.ts`).

## Non-goals
- No screens merged or removed. No change to permissions, plan modules, shortcuts or aliases.
- Cashier and Rider bars stay as they are.

## Approaches considered
1. Fixed bar for management roles + grouped More + folding sidebar (chosen by owner).
2. Per-person pinned slots: rejected for now, needs a settings screen and a saved choice.
3. Merge screens into fewer: rejected for now, largest change.

## Design
- `src/utils/mobileNav.ts`: Owner/Admin/Administrator/Manager priority becomes
  `['home','finance','customers','inventory', ...]`; Sales, Payments & Expenses move into More.
- `src/app/MobileNav.tsx`: More sheet gets a scrollable group-tab strip (only groups the person
  can open; a single group hides the strip). Active tab remembered while the sheet is open.
  Search results ignore the tab filter.
- `src/app/Sidebar.tsx`: each group header is a fold toggle; fold state and "Recent" (last 4,
  excluding Home) saved per device in localStorage inside try/catch.
- Tests: extend the existing nav unit tests for the new priority and for hidden groups.

## Left to the builder
Tile and tab styling (reuse `Segmented`/existing sheet styles), exact "Recent" count, animation.
