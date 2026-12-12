// The "type it again" check, shared by every form that makes an account (staff app and website).
import { confirmProblem, passwordsDiffer, PASSWORDS_DIFFER } from "../utils/passwordRule";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (got !== want) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runPasswordRuleTests(runTest: Run) {
  runTest("Password confirmation: an empty second box is not marked wrong while typing, a different one is", () => {
    eq(passwordsDiffer("Abcdef12", ""), false, "nothing typed yet");
    eq(passwordsDiffer("Abcdef12", "Abcdef13"), true, "different");
    eq(passwordsDiffer("Abcdef12", "abcdef12"), true, "capitals count");
    eq(passwordsDiffer("Abcdef12", "Abcdef12"), false, "the same");
  });

  runTest("Password confirmation: an account is only made when both boxes match", () => {
    eq(confirmProblem("Abcdef12", "Abcdef12"), null, "the same");
    eq(confirmProblem("Abcdef12", ""), "Type your password again to confirm it.", "second box empty");
    eq(confirmProblem("Abcdef12", "Abcdef13"), PASSWORDS_DIFFER, "different");
    eq(confirmProblem("Abcdef12", "Abcdef12 "), PASSWORDS_DIFFER, "a space at the end counts");
  });
}
