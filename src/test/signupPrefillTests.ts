// A guest who asks for an account finds the form filled in with what they gave at checkout.
import { savePrefill, takePrefill } from "../../website/src/signupPrefill";
import { debounced } from "../utils/debounce";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runSignupPrefillTests(runTest: Run) {
  runTest("Sign-up prefill: kept once, for the next form only", () => {
    const g = global as any;
    const before = g.sessionStorage;
    const store = new Map<string, string>();
    g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    try {
      eq(takePrefill(), null, "nothing saved");
      savePrefill({ firstName: "Jane", lastName: "", phone: "+254712345678", email: "jane@x.test" });
      eq(takePrefill(), { firstName: "Jane", lastName: "", phone: "+254712345678", email: "jane@x.test" }, "read");
      eq(takePrefill(), null, "only once");
    } finally {
      g.sessionStorage = before;
    }
  });

  runTest("Debounce: only the last call in a burst runs, after the pause", () => {
    const calls: string[] = [];
    let timer: (() => void) | null = null;
    const fake = { set: (fn: () => void) => { timer = fn; return 1; }, clear: () => { timer = null; } };
    const run = debounced((v: string) => calls.push(v), 300, fake);
    run("a"); run("ab"); run("abc");
    eq(calls, [], "nothing yet");
    (timer as unknown as () => void)();
    eq(calls, ["abc"], "the last one");
  });
}
