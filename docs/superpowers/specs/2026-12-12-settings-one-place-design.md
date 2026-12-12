# Settings in one place - design

Date: 2026-12-12. Status: awaiting owner approval. Project 1 of 2 (project 2 = Paystack mobile money
for businesses + platform billing method switches, designed after this one ships).

## Intent

Today settings are spread over about nine screens (M-Pesa/Airtel/Cards tabs on Payments, Business,
Email, Online orders, Website, Buying, Promotions, Petty Cash, Notifications). The owner wants one
place: every setting lives on the Settings screen, grouped clearly, so a business can find any setting
(especially API connections like Daraja) without knowing which screen hides it. Project 2 adds the
Paystack setup straight into this new home.

## Decisions made by the owner

- **All settings move**, not only connections (business details, email sender + mailboxes, delivery
  fee / minimum order, web address, buying limits, points rules, petty cash categories included).
- **Setup only** moves from the payment tabs: keys, till number and registration, test payment, Paystack
  key. Daily work stays on Payments (prompt lists, till inbox, card payments list).
- **Businesses keep switching each payment method on or off in Settings** (Payments group).
- Settings first, Paystack second.

## Goals

1. One Settings screen holds every business, payment, document, online, email, stock, customer,
   connection, data, device and account setting.
2. Clear groups (below), searchable by keyword as today.
3. Each screen that lost a setting keeps a small "Settings" gear link that opens exactly that section.
4. No role loses access to a setting it can change today.

## Non-goals

- No new settings and no change to what any setting does or where it is saved (no database change).
- Daily lists, reports and records do not move.
- Platform Console settings stay in the Console.

## Anti-goals (failure even if it works)

- The same setting editable in two places.
- A role that could change a setting before can no longer reach it (e.g. a cashier with M-Pesa
  permission but no `settings.view`).
- Payments tabs left as empty shells with nothing but a link.

## Groups and what goes in them

| Group | Sections (current home) |
|---|---|
| **Business** | Business details, contacts, country (Business screen); Logo and cover (Business); VAT (Business) |
| **Payments** | Payment methods on/off (Settings, stays); M-Pesa Daraja: keys, till, register, test payment (Payments → M-Pesa); Airtel Money keys (Payments → Airtel); Paystack key (Payments → Cards) |
| **Receipts & documents** | Receipts & printing + KRA eTIMS (Settings, stays); Invoices (Settings, stays) |
| **Online selling** | Selling online: delivery, fee, minimum order, website assistant (Online orders → Selling online); Web address (Website) |
| **Email** | Sending settings (Email → Settings); Mailboxes (Email → Mailboxes); Email domain and receiving (Website/Email cards) |
| **Stock & spending** | Buying limits and reorder rules (Buying → Settings); Petty cash categories (Petty Cash gear) |
| **Customers & points** | Points rules (Promotions → Points) |
| **Connections** | AI assistant (Settings, stays); Canva connect (Marketing → Studio) |
| **Data** | Export data; Old records (Settings, stay) |
| **This device** | Device permissions (Settings, stays) |
| **Account** | Notifications (Settings; the Notifications screen sheet opens this section instead); Help & tour; Sign out |

Order inside the screen is the table order. A group with no section the user may see is hidden.

## How it works

- **Layout:** keep the existing `SectionNav` (grouped list on the left on desktop, list then detail on
  phone, keyword search). Visual pass with the frontend-design skill at build time; app UI style rules
  apply (shared components only, short descriptions, no gradients/sparkles/tiny caps).
- **Code:** `SettingsView.tsx` (732 lines) becomes a registry + nav. Each section is its own file under
  `src/features/settings/<group>/`. The three payment panels split in two: setup part to Settings,
  daily part stays on Payments (`MpesaPaymentsPanel`, `AirtelPaymentsPanel`, `CardPaymentsPanel`).
  Other moved pieces are lifted out of their screens as components, not copied.
- **Opening a section from elsewhere:** add `{ kind: 'settings'; section }` to `SearchTarget`
  (`src/stores/uiStore.ts`). Gear links and the "Open payment settings" button in Payment Prompts use it.
  Global search lists settings sections by their keywords.
- **Access (my call):** each section keeps the exact permission it uses today. The Settings screen opens
  for anyone holding any section's permission (same pattern as `MONEY_PERMISSIONS`), not only
  `settings.view`. The screen permission list in `src/utils/screens.ts` changes accordingly; the
  database already checks each setting's own permission, so nothing new is needed there.
- **Business screen:** it also holds branches (add / list / switch), which are records, not settings, so
  the screen stays for branches; details, contacts, logo and VAT move and leave a gear link.
- **Canva:** the connect / disconnect step (`canvaConnect`, `canvaDisconnect` in Marketing → Studio) moves
  to Connections; Studio keeps designing and shows "Connect Canva in Settings" when not connected.

## Documents

User guide, administration guide and the generated screens table
(`python3 documentation/tools/generate_reference.py`), current and public, plus PDFs rebuilt, all in the
same change.

## Left to the builder

- Exact section descriptions and keywords.
- Whether a moved piece needs a small wrapper to drop its old screen's layout.
- Finding any other setting not listed above (search for save-settings calls) and placing it by the table.

## Checks

`npx tsc --noEmit`, `npm run test` (`src/test/runTests.ts`), and opening each moved section and each gear
link on the test app for an Owner, a Manager and a Cashier.
