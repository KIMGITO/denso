# Settings in one place - design

Date: 2026-12-12. Status: revised after owner review, awaiting approval. Project 1 of 2 (project 2 =
Paystack mobile money for businesses + Console switches for how companies pay Denso, designed after
this one ships).

## Intent

Connection and payment setup is hidden inside daily screens: the Daraja keys and till registration sit
on Payments → M-Pesa, Airtel keys on Payments → Airtel, the Paystack key on Payments → Cards, KRA eTIMS
inside Receipts, Canva inside Marketing → Studio. The owner wants these setups in Settings, in a few
clear groups, so a business finds any connection (especially Daraja) without knowing which screen hides
it. Project 2 adds the Paystack mobile money setup straight into this new home.

## Decisions made by the owner

- **Setup only** moves from the payment tabs: keys, till number and registration, test payment, Paystack
  key. Daily work stays on Payments (prompt lists, till inbox, card payments list).
- **Businesses keep switching each payment method on or off in Settings.**
- **Stay on their own screens:** points rules (Promotions), petty cash categories (Petty Cash), buying
  limits and reorder rules (Buying), email sender / mailboxes / email domain (Email), web address
  (Website), and business details, contacts, logo and VAT (Business screen).
- **Access:** the Settings tab shows for anyone allowed to change at least one section in it, and they see
  only the sections they may change. Someone with none of them does not see the tab and cannot open it.
- **Fewer groups** (four, below). Personal items (device, notifications, help, sign out) move to Profile.
- Settings first, Paystack second.

## Goals

1. All outside-service connections and payment setup live in Settings.
2. Four groups, searchable by keyword as today.
3. Each screen that lost a setup keeps a small "Settings" gear link that opens exactly that section.
4. No role loses access to a setup it can change today.

## Non-goals

- No new settings and no change to what any setting does or where it is saved (no database change).
- Daily lists, reports and records do not move; the settings listed under "Stay" above do not move.
- Platform Console settings stay in the Console.

## Anti-goals (failure even if it works)

- The same setting editable in two places.
- A role that could change a setup before can no longer reach it.
- A Settings tab that opens empty, or a group heading with nothing under it.
- Payments tabs left as empty shells with nothing but a link.

## Groups and what goes in them

| Group | Sections (current home) |
|---|---|
| **Payments & connections** | Payment methods on/off (Settings, stays); M-Pesa Daraja: keys, till, register, test payment (Payments → M-Pesa); Airtel Money keys (Payments → Airtel); Paystack key (Payments → Cards); KRA eTIMS connect (Receipts → KRA tab, `KraTab`); AI assistant (Settings, stays); Canva connect / disconnect (Marketing → Studio) |
| **Documents** | Receipts & printing without the KRA tab (Settings, stays); Invoices (Settings, stays) |
| **Online selling** | Delivery, delivery fee, minimum order, website assistant (Online orders → "Selling online" tab) |
| **Data** | Export data; Old records (Settings, stay) |

Order inside the screen is the table order. A group with no section the user may change is hidden.

**Personal items move to Profile** (owner decision): Device permissions, Notifications, Help & tour and
Sign out leave Settings and live on Profile, which everyone has (`ProfileView.tsx` already has Sign out
and the tour; the duplicates are merged, not copied). Settings then holds business settings only.

## How it works

- **Layout:** keep the existing `SectionNav` (grouped list on the left on desktop, list then detail on
  phone, keyword search). Visual pass with the frontend-design skill at build time; app UI style rules
  apply (shared components only, short descriptions, no gradients/sparkles/tiny caps).
- **Code:** `SettingsView.tsx` (732 lines) becomes a registry + nav. Each section is its own file under
  `src/features/settings/`. The three payment panels split in two: setup part to Settings, daily part
  stays on Payments (`MpesaPaymentsPanel`, `AirtelPaymentsPanel`, `CardPaymentsPanel`). `KraTab` moves out
  of `ReceiptSettingsPanel`; the Receipts panel keeps its "VAT needs eTIMS" note with a link to the KRA
  section. The Online orders "Selling online" tab and the Canva connect step are lifted out as components,
  not copied.
- **Opening a section from elsewhere:** add `{ kind: 'settings'; section }` to `SearchTarget`
  (`src/stores/uiStore.ts`). Gear links, Studio's "Connect Canva in Settings" and the "Open payment
  settings" button in Payment Prompts use it. The Notifications screen's settings sheet opens
  the notification settings on Profile instead of showing its own copy.
- **Access:** one list of sections, each with the exact permission it uses today. The Settings tab's
  permission becomes "any of those" (same pattern as `MONEY_PERMISSIONS` in `src/app/navConfig.ts`, set
  in `src/utils/screens.ts`), so the menu, search and keyboard shortcut all hide it when the list is empty.
  Old records keeps its admin-only rule. With the personal items on Profile, a role with no setting
  granted (e.g. a rider) sees no Settings tab at all. The database already checks each setting's own
  permission, so nothing new is needed there.

## Documents

User guide, administration guide and the generated screens table
(`python3 documentation/tools/generate_reference.py`), current and public, plus PDFs rebuilt, all in the
same change.

## Left to the builder

- Exact section descriptions and keywords.
- Whether a moved piece needs a small wrapper to drop its old screen's layout.
- If the Online orders screen is left with nothing but lists, the tab simply goes; no placeholder.

## Checks

`npx tsc --noEmit`, `npm run test` (`src/test/runTests.ts`), and on the test app for an Owner, a Manager,
a Cashier and a Rider: open each moved section and each gear link, and check that the Settings groups shown
match each role's permissions.
