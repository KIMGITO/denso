// Business email add-ons (20261231030): the plain-language helpers behind Email > Settings.
import { describeHandleError, receivingWarning, handleAddress } from "../utils/businessEmail";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runBusinessEmailTests(runTest: Run) {
  runTest("Business email: another mail host is named in the warning, with the sub-domain option", () => {
    const w = receivingWarning(["aspmx.l.google.com", "alt1.aspmx.l.google.com"]);
    if (!w || !w.includes("Google") || !w.includes("mail.")) throw new Error(`warning was ${w}`);
    eq(receivingWarning(["mx.someone-else.example"])?.includes("mx.someone-else.example"), true, "unknown host named");
  });
  runTest("Business email: no existing MX means no warning", () => {
    eq(receivingWarning([]), null, "empty");
  });
  runTest("Business email: handle errors become plain sentences", () => {
    eq(describeHandleError('duplicate key value violates unique constraint "business_email_handles_handle_idx"'), "That name is taken. Choose another.", "unique");
    eq(describeHandleError("That name is reserved. Choose another."), "That name is reserved. Choose another.", "already plain");
    eq(describeHandleError(""), "That did not work. Please try again.", "empty");
  });
  runTest("Business email: the address shows the handle on the platform domain, nothing without both", () => {
    eq(handleAddress("kaykays", "denso.co.ke"), "kaykays@denso.co.ke", "full");
    eq(handleAddress(" KayKays ", "denso.co.ke"), "kaykays@denso.co.ke", "capitals and spaces around it are dropped, as in the database");
    eq(handleAddress("", "denso.co.ke"), null, "no handle");
    eq(handleAddress("kaykays", null), null, "no domain");
  });
}
