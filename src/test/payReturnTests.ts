// Coming back from Paystack (docs/superpowers/specs/2026-12-13-paystack-return-and-payment-colours-design.md):
// the note of the open payment, the address we come back to, and the colour of a payment state.
import { appLink, cleanReturnUrl, clearPayNote, readPayNote, savePayNote, type PayNote } from "../utils/payReturn";
import { paymentState } from "../utils/paymentState";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-13T09:00:00Z");
const NOTE: PayNote = { reference: "KKREF0001", userId: "u1", businessId: "b1", tab: "business-management", section: "plan", at: NOW };

/** Runs with a pretend device storage. */
function withStorage(fn: () => void) {
  const g = globalThis as { localStorage?: unknown };
  const real = g.localStorage;
  const kept = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  try {
    fn();
  } finally {
    g.localStorage = real;
  }
}

export function runPayReturnTests(runTest: Run) {
  runTest("Paystack return: only the person and branch that paid see the result", () => withStorage(() => {
    savePayNote(NOTE);
    eq(readPayNote("u2", "b1", NOW), null, "another person");
    eq(readPayNote("u1", "b2", NOW), null, "another branch");
    eq(readPayNote("u1", "b1", NOW + DAY), NOTE, "still kept, up to 24 hours");
    eq(readPayNote("u1", "b1", NOW + DAY + 1), null, "gone after 24 hours");
    eq(readPayNote("u1", "b1", NOW), null, "and removed");
  }));

  runTest("Paystack return: an older payment's end never removes a newer note", () => withStorage(() => {
    savePayNote(NOTE);
    clearPayNote("KKREF0000");
    eq(readPayNote("u1", "b1", NOW), NOTE, "another reference");
    clearPayNote("KKREF0001");
    eq(readPayNote("u1", "b1", NOW), null, "its own");
  }));

  runTest("Paystack return: the address is cleaned, other values stay", () => {
    eq(cleanReturnUrl("https://app.denso.test/?tab=2&pay_back=done&trxref=KKREF0001&reference=KKREF0001"),
      { href: "https://app.denso.test/?tab=2", back: "done" }, "paid");
    eq(cleanReturnUrl("https://app.denso.test/?pay_back=cancelled"), { href: "https://app.denso.test/", back: "cancelled" }, "cancelled");
    eq(cleanReturnUrl("https://app.denso.test/?reference=X1"), { href: "https://app.denso.test/?reference=X1", back: null }, "not a return");
    eq(cleanReturnUrl("https://app.denso.test/?pay_back=other").back, "done", "an unknown word never cancels");
  });

  runTest("Paystack return: the return page opens the right app", () => {
    eq(appLink("?to=android&pay_back=cancelled", false), "com.kaykays.app://pay?pay_back=cancelled", "Denso");
    eq(appLink("?to=android&pay_back=done", true), "com.kaykays.app.test://pay?pay_back=done", "Denso Test");
    eq(appLink("?pay_back=javascript:x", false), "com.kaykays.app://pay?pay_back=done", "nothing from the address is copied");
  });

  runTest("Payment colours: one colour and word for each state", () => {
    const s = (status: string, days: number | null = null, cycle: string | null = "monthly", archived = false) => {
      const r = paymentState({ status, periodEnd: days == null ? null : new Date(NOW + days * DAY).toISOString(), cycle, archived }, NOW);
      return `${r.tone} ${r.label}`;
    };
    eq(s("active", 8), "green Paid", "8 days left");
    eq(s("active", 7), "amber Due soon", "7 days left");
    eq(s("active"), "green Paid", "date not known");
    eq(s("active", null, "manual"), "green Free", "free");
    eq(s("active", 2, "one_time"), "green Paid", "a licence has no due date");
    eq(s("grace", -2), "amber Unpaid (grace)", "grace");
    eq(s("awaiting_payment"), "red Awaiting payment", "first payment");
    eq(s("read_only", -20), "red Read-only", "read-only");
    eq(s("trial"), "blue Trial", "trial");
    eq(s("suspended"), "grey Suspended", "suspended");
    eq(s("active", 20, "monthly", true), "grey Deleted", "deleted");
  });
}
