// Status links remembered on a shopper's device, so a later account can take those orders.
import { forgetTokens, rememberedTokens, rememberToken } from "../../website/src/trackedOrders";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runTrackedOrdersTests(runTest: Run) {
  runTest("Order links: remembered once, newest 20 kept, forgotten after they are claimed", () => {
    const g = global as any;
    const before = g.localStorage;
    const store = new Map<string, string>();
    g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    try {
      eq(rememberedTokens(), [], "none yet");
      rememberToken("a");
      rememberToken("b");
      rememberToken("a");
      eq(rememberedTokens(), ["b", "a"], "no repeats, newest last");
      for (let i = 0; i < 25; i++) rememberToken(`t${i}`);
      eq(rememberedTokens().length, 20, "kept");
      eq(rememberedTokens()[19], "t24", "newest");
      forgetTokens(rememberedTokens().slice(0, 19));
      eq(rememberedTokens(), ["t24"], "one left");
      store.set("kkm_order_links_v1", "not json");
      eq(rememberedTokens(), [], "a damaged list is just empty");
    } finally {
      g.localStorage = before;
    }
  });
}
