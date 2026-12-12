# Settings in One Place Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move payment and outside-service setup (Daraja, Airtel, Paystack, KRA eTIMS, Canva) and the Online selling settings into Settings, in four groups, with personal items moved to Profile and the Settings tab shown only to people allowed to change at least one section.

**Architecture:** One pure registry (`src/features/settings/sections.ts`) lists every section with its group and the exact permission it uses today; the Settings tab permission, global search and the screen all read it. Each section is a component under `src/features/settings/`, lifted (not copied) out of the screen it lived on; old screens open a section through `openSettings(section)`, which sets a `SearchTarget` of kind `settings`.

**Tech Stack:** React + TypeScript (strict), Zustand stores, lucide-react icons, shared components in `src/components/shared/`, tests in `src/test/*.ts` run by `npm run test` (tsx, no DOM).

**Spec:** `docs/superpowers/specs/2026-12-12-settings-one-place-design.md`

## Global Constraints

- No database change; every setting keeps the permission it checks today.
- Shared components only (`SearchableDropdown`, `NumberInput`, `Input`, `Switch`, `Checkbox`, `Segmented`/`Choice`); a raw `<select>` met while editing is replaced in the same change.
- UI text: short descriptions, no sparkles, gradients or tiny caps; every loading state uses the shared `Loader`.
- Per-branch state (Daraja keys, till) must reload via `onBranchChange()`.
- No Claude attribution lines in commits.
- Documentation rule: affected docs (current + public) updated, `generate_reference.py` re-run, PDFs rebuilt, in this change.
- Finishing rule: anything not live gets a **To finish** entry in `docs/TO_FINISH.md`.

## Review Focus

1. **Switching branch while a payment setup section is open** - the Daraja/Airtel status must reload for the new branch (moved code keeps its `onBranchChange` effect). Checked by hand in Task 4.
2. **Plan without the AI or online store module** - AI, Canva and Online selling sections hidden, the rest still shown. Test in Task 1.
3. **A link to a section the role may not see** (gear link, old search result) - opens the first section the role may see, never a blank pane. Test in Task 1 (`pickSection`).
4. **Phone width** - a gear link opens the section itself, not the section list. Checked by hand in Task 3.
5. **Manager after the move** - keeps Receipts and Invoices (and Canva with the module) and no longer sees Device/Notifications in Settings, because those are on Profile. Test in Task 1.

---

### Task 1: Section registry and who opens Settings

**Files:**
- Create: `src/features/settings/sections.ts`
- Create: `src/test/settingsSectionsTests.ts`
- Modify: `src/test/runTests.ts` (register the new test file like `runNavGroupTests`)
- Modify: `src/utils/screens.ts` (settings entry `permissions: SETTINGS_PERMISSIONS`, keywords add "daraja", "paystack", "kra", "canva", "connections")
- Modify: `src/utils/shortcuts.ts` (`settings-key` permissions `SETTINGS_PERMISSIONS`)

**Interfaces:**
- Produces:
  - `type SettingsSectionId = 'methods' | 'mpesa' | 'airtel' | 'paystack' | 'kra' | 'ai' | 'canva' | 'receipts' | 'invoices' | 'online' | 'export' | 'records'`
  - `type SettingsGroup = 'Payments & connections' | 'Documents' | 'Online selling' | 'Data'`
  - `interface SettingsSection { id: SettingsSectionId; group: SettingsGroup; label: string; description: string; keywords: string; permissions: PermissionCode[] /* any one */; adminOnly?: boolean; module?: string }` (no icons: this file stays pure so `screens.ts` can import it)
  - `SETTINGS_SECTIONS: SettingsSection[]` in table order: methods, mpesa, airtel, paystack, kra, ai, canva, receipts, invoices, online, export, records
  - `SETTINGS_PERMISSIONS: PermissionCode[]` = de-duplicated union of all sections' permissions
  - `settingsSectionsFor(role: string, has: (module: string) => boolean = hasModule): SettingsSection[]`
  - `pickSection(requested: string | null | undefined, allowed: SettingsSection[]): SettingsSectionId | null`

Permissions and modules (exactly what each piece checks today):

| id | permissions | other |
|---|---|---|
| methods | `payments.configure` | |
| mpesa, airtel, paystack, kra | `settings.integrations` | |
| ai | `settings.integrations` | module `ai` |
| canva | `marketing.manage` | module `online_store` |
| receipts, invoices | `settings.tax` | |
| online | `website.manage` | module `online_store` |
| export | `settings.storage`, `export.data` | |
| records | none | `adminOnly` (use `isAdminRole` from `src/services/logCleanup`) |

- [ ] **Step 1: Write the failing tests** in `settingsSectionsTests.ts` (same `Run`/`eq` style as `navGroupTests.ts`):
  - `"Settings: an owner sees every section, in table order"`: `ids(settingsSectionsFor('Owner', () => true))` equals the 12 ids above.
  - `"Settings: a manager sees documents and Canva only"`: with all modules, `['canva','receipts','invoices']`; with `() => false`, `['receipts','invoices']`.
  - `"Settings: cashiers and riders see nothing and cannot open the tab"`: `settingsSectionsFor('Cashier')` and `('Rider')` are `[]`; `canOpenScreen('Cashier','settings') === false`, `canOpenScreen('Rider','settings') === false`, `canOpenScreen('Manager','settings') === true`.
  - `"Settings: no AI or online store module hides AI, Canva and Online selling"`: Owner with `(m) => m !== 'ai' && m !== 'online_store'` has no `ai`, `canva`, `online`, and still has `mpesa`.
  - `"Settings: pickSection falls back to the first allowed section"`: `pickSection('kra', managerSections) === 'canva'` (first allowed), `pickSection('receipts', managerSections) === 'receipts'`, `pickSection(null, []) === null`.
- [ ] **Step 2:** `npm run test` - expect FAIL (module not found).
- [ ] **Step 3:** Implement `sections.ts`; point `screens.ts` and the `settings-key` shortcut at `SETTINGS_PERMISSIONS`. Check how `canOpenScreen` applies `module` so a plan without any module still opens Settings for `methods`.
- [ ] **Step 4:** `npm run test` and `npx tsc --noEmit` - expect PASS (fix the existing "Screen access follows the roles' permissions" test only if it asserted the old `settings.view` rule, keeping its intent).
- [ ] **Step 5:** Commit `feat(settings): one list of settings sections decides who opens Settings`.

### Task 2: Opening a section from anywhere

**Files:**
- Create: `src/features/settings/openSettings.ts`
- Modify: `src/stores/uiStore.ts` (`SearchTarget` adds `| { kind: "settings"; section: SettingsSectionId }`)
- Modify: `src/utils/shortcuts.ts` (FEATURES)
- Modify: `src/components/GlobalSearch.tsx` (a feature with `screen: "settings"` calls `openSettings(f.target)` in place of `pressShortcut`)
- Modify: `src/test/runTests.ts` (the "no button tagged" loop skips `screen: "settings"` features; new assertion below)

**Interfaces:**
- Consumes: `SettingsSectionId`, `SETTINGS_SECTIONS` (Task 1).
- Produces: `openSettings(section: SettingsSectionId): void` = `setActiveTab('settings')` + `setSearchTarget({ kind: 'settings', section })`.

FEATURES changes (keep ids, titles and keywords; set `screen: "settings"` and `target` = section id):
- `payment-switch` → target `methods`.
- `receipt-settings` → target `receipts`.
- `kra-etims` → target `kra`, permissions `["settings.integrations"]`, description "Settings → KRA eTIMS".
- `airtel-setup` → target `airtel`, permissions `["settings.integrations"]`, description "Settings → Airtel Money".
- `mpesa-till` → stays for till payments: `screen: "unclaimed-payments"`, no target.
- New `mpesa-setup` "M-Pesa (Daraja) setup", target `mpesa`, `["settings.integrations"]`, keywords `["daraja","consumer key","passkey","shortcode","till number","register till","stk"]`.
- New `paystack-setup` "Paystack", target `paystack`, `["settings.integrations"]`, keywords `["paystack","card","secret key","online card"]`.
- New `canva-connect` "Connect Canva", target `canva`, `["marketing.manage"]`, keywords `["canva","connect canva","disconnect canva"]`.
- New `online-selling` "Selling online", target `online`, `["website.manage"]`, keywords `["delivery fee","minimum order","website assistant","online delivery"]`.

- [ ] **Step 1: Write the failing test** in `settingsSectionsTests.ts`: `"Settings: every search result for Settings names a real section, with that section's permission"` - for each `FEATURES` entry with `screen === 'settings'`: `target` is a `SETTINGS_SECTIONS` id, and every permission it lists is one of that section's permissions. Plus `featuresFor('Manager').some(f => f.id === 'kra-etims') === false`.
- [ ] **Step 2:** `npm run test` - expect FAIL.
- [ ] **Step 3:** Implement the changes above.
- [ ] **Step 4:** `npm run test`, `npx tsc --noEmit` - PASS.
- [ ] **Step 5:** Commit `feat(settings): open a settings section from search and other screens`.

### Task 3: Settings screen rebuilt; personal items move to Profile

**Files:**
- Modify: `src/features/SettingsView.tsx` (becomes registry + `SectionNav`; target well under its current 732 lines)
- Create: `src/features/settings/icons.ts` (`SECTION_ICONS: Record<SettingsSectionId, React.ElementType>`)
- Create: `src/features/settings/AiSettings.tsx` (the AI block lifted from `SettingsView`)
- Create: `src/components/DevicePermissionsPanel.tsx` (the device block lifted from `SettingsView`)
- Modify: `src/features/ProfileView.tsx` (adds Notifications = `NotificationSettingsPanel` with `id="notification-settings"`, and `DevicePermissionsPanel`; Sign out and tour already there)
- Modify: `src/features/NotificationsView.tsx` (the "Notification settings" button goes to Profile and scrolls to `notification-settings`; its sheet is removed)
- Modify: `src/app/ScreenRouter.tsx` (drop `onRestartTour` from `SettingsView`)

**Interfaces:**
- Consumes: `settingsSectionsFor`, `pickSection` (Task 1); `SearchTarget` kind `settings` (Task 2).
- Produces: `SettingsView` renders `SECTION_COMPONENTS: Partial<Record<SettingsSectionId, React.ComponentType>>`; later tasks add one entry each. A section without a component yet is left out of the nav.

- [ ] **Step 1:** Load the `frontend-design:frontend-design` skill and settle the look within the app's existing style (SectionNav kept: grouped list on desktop, list then detail on phone).
- [ ] **Step 2:** Build the screen: sections = `settingsSectionsFor(role)` filtered to those with a component; active = `pickSection(selected ?? searchTarget?.section, sections)`; on a `settings` search target set the section, open it on phone (`phoneOpen`), then clear the target. Remove the Device, Notifications, Help and Sign out sections, and the unused `kkm_allow_worker_personal_settings` lock (nothing writes it).
- [ ] **Step 3:** Wire existing panels: methods `PaymentMethodsPanel`, ai `AiSettings`, receipts `ReceiptSettingsPanel`, invoices `InvoiceSettingsPanel`, export `DataExportPanel` + `FullExportPanel` (each under its own permission as today), records `LogCleanupPanel`.
- [ ] **Step 4:** Profile and Notifications changes above.
- [ ] **Step 5:** `npx tsc --noEmit`, `npm run test` - PASS. Run the app on the test DB (`npm run dev`): as Owner, every group shows; Profile shows notifications and device permissions; at 400 px width a search result for "receipts" opens the Receipts section itself.
- [ ] **Step 6:** Commit `feat(settings): four groups; device, notifications, help and sign out on Profile`.

### Task 4: Payment setup moves (M-Pesa, Airtel, Paystack)

**Files:**
- Create: `src/features/settings/payments/MpesaSetup.tsx` (all of `MpesaPaymentsPanel`'s connection section: keys, till, register, test payment sheet, status; keeps the "To ask a customer to pay, use Payment Prompts" line)
- Create: `src/features/settings/payments/AirtelSetup.tsx` (`AirtelPaymentsPanel`'s connection section plus its "Taking Airtel Money" help)
- Create: `src/features/settings/payments/PaystackSetup.tsx` (`CardPaymentsPanel`'s connection section)
- Delete: `src/components/MpesaPaymentsPanel.tsx`, `src/components/payments/AirtelPaymentsPanel.tsx` (nothing daily is left in them)
- Modify: `src/components/payments/CardPaymentsPanel.tsx` (keeps "paid but no sale" and "Recent card payments"; when not connected shows a "Set up Paystack in Settings" button for `settings.integrations`, else "Ask an owner or admin to connect Paystack.")
- Modify: `src/features/BusinessManagementView.tsx` (`MoneyTab` drops `mpesa` and `airtel`; remove their tab entries, imports and render lines; Cards tab label "Card payments")
- Modify: `src/features/PaymentPromptView.tsx` ("Open payment settings" calls `openSettings('mpesa')`)
- Modify: `src/features/SettingsView.tsx` (register mpesa, airtel, paystack)

**Interfaces:**
- Consumes: `openSettings` (Task 2), `SECTION_COMPONENTS` (Task 3).
- Produces: default exports `MpesaSetup`, `AirtelSetup`, `PaystackSetup`, each taking no props.

Note: the M-Pesa and Airtel tabs leave Payments, because only setup and one help line were on them (spec anti-goal: no empty shells). Till money still shows on Payments and Unclaimed; prompts stay on Payment Prompts.

- [ ] **Step 1:** Move the code (cut, don't copy); `grep -rn "MpesaPaymentsPanel\|AirtelPaymentsPanel\|'mpesa'\|\"mpesa\"\|'airtel'" src/features/BusinessManagementView.tsx src/components` shows no leftover tab use.
- [ ] **Step 2:** `npx tsc --noEmit`, `npm run test` - PASS (the "no button tagged" test catches any shortcut still pointing at `money-airtel`; remove that tag's shortcut entry if it has one).
- [ ] **Step 3:** On the test app as Owner: connect Daraja sandbox keys in Settings → M-Pesa, save till, switch branch and see that branch's status; Payment Prompts' button opens Settings → M-Pesa; Payments shows Payments, Card payments, Expenses only.
- [ ] **Step 4:** Commit `feat(settings): M-Pesa, Airtel and Paystack setup live in Settings`.

### Task 5: KRA eTIMS and Canva move

**Files:**
- Create: `src/features/settings/connections/KraSetup.tsx` (`KraTab` from `ReceiptSettingsPanel.tsx`, permission `settings.integrations`)
- Create: `src/features/settings/connections/CanvaSetup.tsx` (status, Connect, "I have connected", Disconnect, from `StudioScreen.tsx` `CanvaPanel`)
- Modify: `src/components/receipts/ReceiptSettingsPanel.tsx` (drop the `kra` tab; the "No VAT: KRA eTIMS is not connected." line gets a "Connect in Settings" button → `openSettings('kra')` for `settings.integrations`)
- Modify: `src/features/marketing/StudioScreen.tsx` (`CanvaPanel` not connected and configured: shows "Connect Canva in Settings" → `openSettings('canva')` instead of the connect buttons; the by-hand steps stay; Disconnect button removed)
- Modify: `src/features/SettingsView.tsx` (register kra, canva)

- [ ] **Step 1:** Move the code.
- [ ] **Step 2:** `npx tsc --noEmit`, `npm run test` - PASS.
- [ ] **Step 3:** On the test app: Receipts has no KRA tab and its link opens Settings → KRA eTIMS; Studio's link opens Settings → Canva.
- [ ] **Step 4:** Commit `feat(settings): KRA eTIMS and Canva connections live in Settings`.

### Task 6: Online selling settings move

**Files:**
- Create: `src/features/settings/online/OnlineSellingSettings.tsx` (`SettingsTab` from `OnlineStoreView.tsx`, prop-less, reads `activeBusinessId`)
- Modify: `src/features/OnlineStoreView.tsx` (`TabId` drops `settings`; tab list drops "Selling online"; header gets a small gear "Settings" link → `openSettings('online')` for `website.manage`)
- Modify: `src/features/SettingsView.tsx` (register online)

- [ ] **Step 1:** Move the code.
- [ ] **Step 2:** `npx tsc --noEmit`, `npm run test` - PASS.
- [ ] **Step 3:** On the test app: change the delivery fee in Settings → Online selling; the website checkout shows the new fee.
- [ ] **Step 4:** Commit `feat(settings): selling online settings live in Settings`.

### Task 7: Documents and finishing

**Files:**
- Modify: whatever `grep -rln "Payments → M-Pesa\|Payments → Airtel\|Payments → Cards\|KRA eTIMS\|Selling online\|Settings" documentation/current documentation/public README.md` finds that describes the old places (user guide, administration guide, glossary as needed); version line and date at the top of each edited doc
- Regenerate: `python3 documentation/tools/generate_reference.py`
- Rebuild: `python3 documentation/tools/build_current_pdf.py`, `python3 documentation/tools/build_public_pdf.py`
- Modify: `docs/TO_FINISH.md` (new top entry)

- [ ] **Step 1:** Update the docs from the code (name files where it helps); public docs carry no prices, URLs or secrets.
- [ ] **Step 2:** Regenerate the tables and rebuild PDFs; both commands exit 0.
- [ ] **Step 3:** Add the To finish entry: (1) ship to test (`npm run ship`, or the project's ship command), (2) **You:** on Denso Test, sign in as Owner, Manager and Cashier and check Settings shows 4 / documents-only / no tab, (3) `npm run promote` after the check.
- [ ] **Step 4:** Final `npx tsc --noEmit` and `npm run test` - PASS. Commit `docs: settings in one place`.
