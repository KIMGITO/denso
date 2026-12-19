// A code emailed and not used yet survives the app being closed (src/app/auth/pendingCode.ts).
import { clearPendingCodeStep, readPendingCodeStep, savePendingCodeStep } from "../app/auth/pendingCode";

type Run = (name: string, fn: () => void) => void;
const MINUTE = 60 * 1000;
const eq = (got: unknown, want: unknown, what: string) => {
  if (got !== want) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

function withStorage(fn: (store: Map<string, string>) => void) {
  const g = global as any;
  const before = g.localStorage;
  const store = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  };
  try { fn(store); } finally { g.localStorage = before; }
}

export function runPendingCodeTests(runTest: Run): void {
  runTest("A pending email code is kept for its screen and email, never the code", () => withStorage((store) => {
    savePendingCodeStep("verify", "a@b.co");
    const step = readPendingCodeStep();
    eq(step?.screen, "verify", "screen");
    eq(step?.email, "a@b.co", "email");
    eq([...store.values()].join("").includes("password"), false, "no password kept");
  }));
  runTest("Saving the same step again keeps when the code was sent", () => withStorage(() => {
    savePendingCodeStep("verify", "a@b.co");
    const first = readPendingCodeStep()!.sentAt;
    savePendingCodeStep("verify", "a@b.co");
    eq(readPendingCodeStep()!.sentAt, first, "sentAt");
  }));
  runTest("A pending code is forgotten after 30 minutes or when used", () => withStorage(() => {
    savePendingCodeStep("verify-reset-code", "a@b.co");
    const sent = readPendingCodeStep()!.sentAt;
    eq(readPendingCodeStep(sent + 31 * MINUTE), null, "expired");
    eq(readPendingCodeStep(), null, "removed once expired");
    savePendingCodeStep("verify", "a@b.co");
    clearPendingCodeStep();
    eq(readPendingCodeStep(), null, "cleared");
  }));
  runTest("A broken pending code entry is ignored", () => withStorage((store) => {
    store.set("kkm_pending_code_v1", "{not json");
    eq(readPendingCodeStep(), null, "bad json");
    store.set("kkm_pending_code_v1", JSON.stringify({ screen: "login", email: "a@b.co", sentAt: Date.now() }));
    eq(readPendingCodeStep(), null, "wrong screen");
  }));
}
