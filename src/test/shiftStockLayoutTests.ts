// Owner's asks of 2026-12-31: a new product starts with no stock (stock is added later by Restock,
// which records what it cost), and clocking in and out lives on the Shift screen, not in a bar on
// every screen. Only "Still working?" and the clocked-out notice still show on every screen.
import { readFileSync } from "node:fs";

type Run = (name: string, fn: () => void) => void;
const ok = (cond: unknown, what: string) => {
  if (!cond) throw new Error(what);
};
const read = (file: string) => readFileSync(file, "utf8");

export function runShiftStockLayoutTests(runTest: Run) {
  runTest("Add product: no starting stock box, the product is saved with 0 and stock comes by Restock", () => {
    const inv = read("src/features/InventoryView.tsx");
    const addForm = inv.slice(inv.indexOf("{isAddingProduct && ("), inv.indexOf("{isEditingProduct && editingProduct && ("));
    ok(addForm.length > 0, "the add form is found");
    ok(!addForm.includes('name="stock"') && !addForm.includes("Stock you have now"), "no stock box on the add form");
    ok(addForm.includes("Adjust stock, then Restock"), "the form says where stock is added");
    ok(inv.includes("stock: 0,") && !inv.includes("stock: vals.madeToOrder ? 0 : Number(vals.stock)"), "a new product is saved with 0 stock");
  });

  runTest("Add ingredient: no opening stock box, the ingredient is saved with 0 and stock comes by Restock", () => {
    const sheet = read("src/components/ingredients/IngredientSheet.tsx");
    ok(!sheet.includes("Opening stock") && !sheet.includes("setStock"), "no opening stock box on the ingredient form");
    ok(sheet.includes("stock: 0,"), "a new ingredient is saved with 0 stock");
    ok(sheet.includes("Adjust stock, then Restock"), "the form says where stock is added");
  });

  runTest("Clock in and out: on the Shift screen; every screen shows only the urgent messages", () => {
    ok(read("src/App.tsx").includes("<ClockBar alertsOnly />"), "the top of every screen shows only Still working? and the clocked-out notice");
    ok(read("src/App.tsx").includes("activeTab !== 'dashboard' && <ClockBar alertsOnly />"), "not twice on the Shift screen, which has the full bar");
    const dash = read("src/features/DashboardView.tsx");
    ok(dash.includes("import ClockBar from") && dash.includes("<ClockBar />"), "the Shift screen has the clock in and out bar");
    const bar = read("src/components/ClockBar.tsx");
    ok(bar.includes("alertsOnly"), "the bar knows when it shows only the urgent messages");
    const tour = read("src/app/tour.ts");
    const step = tour.slice(tour.indexOf("'#clock-bar'"), tour.indexOf("}", tour.indexOf("'#clock-bar'")));
    ok(step.includes("tab: 'dashboard'"), "the guided tour opens the Shift screen to show clocking in");
  });
}
