// Settings in one place (docs/superpowers/specs/2026-12-12-settings-one-place-design.md):
// which sections each role sees, and who may open the Settings tab at all.
import { pickSection, settingsSectionsFor } from "../features/settings/sections";
import { canOpenScreen } from "../utils/screens";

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
}
