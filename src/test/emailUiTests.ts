// Shared pieces of the Email screens and editors: role choices, auto-draft saving.
import { roleChoices, toggleRole } from "../components/shared/RoleCheckboxes";
import { createAutoSaver, type DraftState } from "../components/shared/useAutoDraft";

type Run = (name: string, fn: () => void) => void;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runEmailUiTests(runTest: Run) {
  runTest("RoleCheckboxes: offers the app's roles minus the excluded ones", () => {
    eq(roleChoices([], ["Owner"], ["Owner", "Admin", "Manager"]).map((c) => c.role), ["Admin", "Manager"], "excluded role hidden");
  });
  runTest("RoleCheckboxes: a saved role the app no longer has stays visible as removed", () => {
    eq(roleChoices(["Staff"], [], ["Manager"]), [{ role: "Manager", removed: false }, { role: "Staff", removed: true }], "stale role kept");
  });
  runTest("RoleCheckboxes: toggleRole adds once and removes", () => {
    eq(toggleRole(["Manager"], "Cashier", true), ["Manager", "Cashier"], "added");
    eq(toggleRole(["Manager", "Cashier"], "Cashier", true), ["Manager", "Cashier"], "not twice");
    eq(toggleRole(["Manager", "Cashier"], "Manager", false), ["Cashier"], "removed");
  });
}

/** The auto-draft tests wait on timers, so they run on their own and report when done. */
export async function runAutoDraftTests(): Promise<void> {
  const runTest = async (name: string, fn: () => Promise<void>) => {
    try { await fn(); console.log(`✅ TEST PASSED: ${name}`); } catch (e) { console.error(`❌ TEST FAILED: ${name}`); throw e; }
  };
  await runTest("Auto draft: many quick changes make one save of the newest value", async () => {
    const saves: number[] = [];
    const a = createAutoSaver<number>({ save: async (v) => { saves.push(v); }, delayMs: 10, onState: () => {} });
    a.change(0, true);
    a.change(1); a.change(2); a.change(3);
    await sleep(40);
    eq(saves, [3], "one save, newest value");
    a.dispose();
  });
  await runTest("Auto draft: a value equal to the saved one does not save", async () => {
    const saves: number[] = [];
    const a = createAutoSaver<number>({ save: async (v) => { saves.push(v); }, delayMs: 5, onState: () => {} });
    a.change(7, true);
    a.change(7);
    await sleep(25);
    eq(saves, [], "nothing saved");
    a.dispose();
  });
  await runTest("Auto draft: a change during a save is saved right after, once", async () => {
    const saves: number[] = [];
    const a = createAutoSaver<number>({ save: async (v) => { saves.push(v); await sleep(30); }, delayMs: 5, onState: () => {} });
    a.change(0, true);
    a.change(1);
    await sleep(15);
    a.change(2);
    await sleep(100);
    eq(saves, [1, 2], "two saves in order, no overlap");
    a.dispose();
  });
  await runTest("Auto draft: a failed save keeps the change pending and retries on flush", async () => {
    let fail = true;
    const saves: number[] = [];
    let last: DraftState | null = null;
    const a = createAutoSaver<number>({
      save: async (v) => { if (fail) throw new Error("offline"); saves.push(v); },
      delayMs: 5, onState: (s) => { last = s; },
    });
    a.change(0, true);
    a.change(1);
    await sleep(30);
    eq([last!.status, last!.dirty], ["error", true], "error shown, change kept");
    fail = false;
    a.change(1);
    await a.flush();
    eq(saves, [1], "saved after the connection came back");
    eq(last!.status, "saved", "status saved");
    a.dispose();
  });
}
