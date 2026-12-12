// Settings in one place (docs/superpowers/specs/2026-12-12-settings-one-place-design.md):
// which sections each role sees, and who may open the Settings tab at all.
import { pickSection, settingsSectionsFor, SETTINGS_SECTIONS } from "../features/settings/sections";
import { FEATURES, featuresFor } from "../utils/shortcuts";
import { canOpenScreen } from "../utils/screens";
import { readFileSync } from "node:fs";

const source = (path: string) => readFileSync(path, "utf8");

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ids = (list: { id: string }[]) => list.map((s) => s.id);
const all = () => true;
const none = () => false;

export function runSettingsSectionsTests(runTest: Run) {
  runTest("Settings: an owner sees every section, in table order", () => {
    eq(ids(settingsSectionsFor("Owner", all)),
      ["methods", "mpesa", "airtel", "paystack", "kra", "ai", "canva", "receipts", "invoices", "online", "export", "records"], "owner");
  });

  runTest("Settings: a manager sees documents and Canva only", () => {
    eq(ids(settingsSectionsFor("Manager", all)), ["canva", "receipts", "invoices"], "manager, all modules");
    eq(ids(settingsSectionsFor("Manager", none)), ["receipts", "invoices"], "manager, no modules");
  });

  runTest("Settings: cashiers and riders see nothing and cannot open the tab", () => {
    eq(settingsSectionsFor("Cashier", all), [], "cashier sections");
    eq(settingsSectionsFor("Rider", all), [], "rider sections");
    eq(canOpenScreen("Cashier", "settings"), false, "cashier opens settings");
    eq(canOpenScreen("Rider", "settings"), false, "rider opens settings");
    eq(canOpenScreen("Manager", "settings"), true, "manager opens settings");
  });

  runTest("Settings: no AI or online store module hides AI, Canva and Online selling", () => {
    const got = ids(settingsSectionsFor("Owner", (m) => m !== "ai" && m !== "online_store"));
    eq(["ai", "canva", "online"].filter((id) => got.includes(id)), [], "hidden sections");
    eq(got.includes("mpesa"), true, "M-Pesa still shown");
  });

  runTest("Settings: pickSection falls back to the first allowed section", () => {
    const manager = settingsSectionsFor("Manager", all);
    eq(pickSection("kra", manager), "canva", "not allowed, first allowed");
    eq(pickSection("receipts", manager), "receipts", "allowed");
    eq(pickSection(null, []), null, "nothing allowed");
  });

  runTest("Settings: every search result for Settings names a real section, with that section's permission", () => {
    const settings = FEATURES.filter((f) => f.screen === "settings");
    for (const f of settings) {
      const section = SETTINGS_SECTIONS.find((s) => s.id === f.target);
      if (!section) throw new Error(`${f.id}: target ${f.target} is not a settings section`);
      const off = f.permissions.filter((p) => !(section.permissions as string[]).includes(p));
      eq(off, [], `${f.id} permissions outside its section`);
    }
    for (const id of ["payment-switch", "receipt-settings", "kra-etims", "airtel-setup", "mpesa-setup", "paystack-setup", "canva-connect", "online-selling"]) {
      eq(settings.some((f) => f.id === id), true, `${id} opens Settings`);
    }
    eq(featuresFor("Manager").some((f) => f.id === "kra-etims"), false, "a manager does not find KRA setup");
  });

  runTest("Settings: the screen guard and both menus use the sections' permissions, not settings.view", () => {
    const router = source("src/app/ScreenRouter.tsx");
    const guard = router.slice(router.indexOf('key="settings-view"'), router.indexOf("<SettingsView"));
    eq(guard.includes("permission={SETTINGS_PERMISSIONS}"), true, "ScreenRouter guards Settings with SETTINGS_PERMISSIONS");
    eq(/id: 'settings', label: 'Settings', icon: Settings, permission: SETTINGS_PERMISSIONS/.test(source("src/app/navConfig.ts")), true, "navConfig settings tab");
    const sidebar = source("src/app/Sidebar.tsx");
    const entry = sidebar.slice(sidebar.indexOf("id: 'settings'"), sidebar.indexOf("id: 'about'"));
    eq(entry.includes("SETTINGS_PERMISSIONS"), true, "Sidebar settings entry");
  });

  runTest("Settings: search has no old Settings shortcuts that ignore sections", () => {
    const search = source("src/components/GlobalSearch.tsx");
    eq(search.includes('onNavigateTab("settings")'), false, "no plain jump to Settings from search");
    eq(FEATURES.some((f) => f.id === "ai-settings" && f.target === "ai"), true, "AI settings is a Settings search result");
  });

  runTest("Settings: Payments links to M-Pesa and Airtel setup, and no text points at the old places", () => {
    const money = source("src/features/BusinessManagementView.tsx");
    eq(money.includes("openSettings('mpesa')") && money.includes("openSettings('airtel')"), true, "Payments links to both setups");
    eq(source("src/features/settings/payments/AirtelSetup.tsx").includes("Payments → Methods"), false, "Airtel setup names the old Methods place");
  });
}
