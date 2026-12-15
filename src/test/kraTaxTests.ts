// The KRA monthly file's helpers (src/services/kra/kraMonths.ts): the PIN format, months in Kenya
// time, and when a month may be marked as submitted.
import { canSubmitMonth, currentKraMonth, isValidKraPin, kraMonthLabel, vatPercentFromProfile } from "../services/kra/kraMonths";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runKraTaxTests(runTest: Run) {
  runTest("KRA: a PIN is a capital letter, nine digits and a capital letter", () => {
    eq(isValidKraPin("P051234567X"), true, "P051234567X");
    eq(isValidKraPin("p051234567x"), false, "lower case");
    eq(isValidKraPin("P05123456X"), false, "eight digits");
  });

  runTest("KRA: the month is Kenya time (21:30 UTC on 30 Nov is already December)", () => {
    eq(currentKraMonth(new Date("2026-11-30T21:30:00Z")), "2026-12", "after midnight in Nairobi");
    eq(currentKraMonth(new Date("2026-11-30T20:30:00Z")), "2026-11", "before midnight in Nairobi");
  });

  runTest("KRA: only a month that has ended can be marked as submitted", () => {
    const now = new Date("2026-12-15T10:00:00Z");
    eq(canSubmitMonth("2026-12", now), false, "this month");
    eq(canSubmitMonth("2026-11", now), true, "last month");
  });

  runTest("KRA: months read as words", () => {
    eq(kraMonthLabel("2026-11"), "November 2026", "label");
  });

  runTest("KRA: VAT follows the tax status, not a KRA connection", () => {
    eq(vatPercentFromProfile({ taxPercentage: 16 }, { vatRegistered: true }), 16, "VAT registered");
    eq(vatPercentFromProfile({ taxPercentage: 16 }, { vatRegistered: false }), 0, "Turnover Tax");
    eq(vatPercentFromProfile({ taxPercentage: 16 }, undefined), 0, "not loaded yet");
  });
}
