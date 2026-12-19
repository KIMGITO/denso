// One stock alert per sale, and the app's own alert follows notification levels
// (design 2026-12-19 quieter notifications).
import { stockAlertText } from "../services/notifications/notificationService";
import { NotificationPreferences } from "../services/notifications/notificationPreferences";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string): void => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const low = (name: string) => ({ name, stock: 2, minStock: 5, unit: "kg", out: false });
const out = (name: string) => ({ name, stock: 0, minStock: 5, unit: "kg", out: true });

export function runStockAlertTests(runTest: Run): void {
  runTest("Stock alerts: one product keeps today's wording", () => {
    eq(stockAlertText([low("Sugar")], false), { title: "Running low", message: "Sugar: 2 kg left (you restock at 5)." }, "one low");
    eq(stockAlertText([], false), null, "none");
    eq(stockAlertText([out("Milk")], false), null, "out items are not low");
  });

  runTest("Stock alerts: several products make one alert", () => {
    eq(stockAlertText([low("Sugar"), low("Milk"), low("Bread")], false),
      { title: "3 products running low", message: "Sugar, Milk and Bread are running low." }, "three low");
    eq(stockAlertText([out("Milk"), out("Bread"), low("Sugar")], true),
      { title: "2 products out of stock", message: "Milk and Bread are out of stock." }, "two out");
  });

  runTest("Notification levels in the app", () => {
    NotificationPreferences.setForTest({
      userId: "u1", role: "Owner", paused: false, hiddenTypes: [], canSetBusiness: true,
      businessLevels: [
        { type: "Payment Received", level: "quiet", rings: false },
        { type: "Out Of Stock", level: "sound", rings: false },
      ],
      categories: [
        { category: "stock", types: ["Out Of Stock"], locked: false, followsRole: false, enabled: false, level: "off" },
        { category: "payments", types: ["Payment Received"], locked: false, followsRole: false, enabled: true, level: "sound" },
      ],
    });
    eq(NotificationPreferences.levelFor("Payment Received"), "quiet", "business quiet wins over person sound");
    eq(NotificationPreferences.levelFor("Out Of Stock"), "off", "person off");
    eq(NotificationPreferences.levelFor("Unknown"), "sound", "unknown type sounds");
    eq(NotificationPreferences.isTypeEnabled("Out Of Stock"), false, "off is not shown");
    NotificationPreferences.setForTest(null);
    eq(NotificationPreferences.levelFor("Payment Received"), "sound", "before settings load");
  });
}
