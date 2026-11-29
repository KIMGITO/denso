// Sign-in and joining codes (src/services/joinCodes.ts, 20261219001): reading a code from what
// was typed, scanned or opened, showing it as ABCD-EFGH, and the invited-email check.
import { cleanCode, codeFrom, codeUseMessage, fitsEmailHint, showCode } from "../services/joinCodes";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string): void => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runJoinCodeTests(runTest: Run): void {
  runTest("Join codes: read from typing, links and QR text; 8 characters only", () => {
    eq(cleanCode("abcd-efgh"), "ABCDEFGH", "dash and case");
    eq(codeFrom("ABCD-EFGH"), "ABCDEFGH", "typed with dash");
    eq(codeFrom(" abcd efgh "), "ABCDEFGH", "spaces");
    eq(codeFrom("https://app.example.com/?join=ABCD-EFGH"), "ABCDEFGH", "join link");
    eq(codeFrom("https://app.example.com/?invite=abcdefgh"), "ABCDEFGH", "invitation link");
    eq(codeFrom("INV-ABCDEFGH"), "ABCDEFGH", "old prefix");
    eq(codeFrom("ABC123"), null, "6 characters is not a business code");
    eq(codeFrom("https://example.com/menu"), null, "a link without a code");
    eq(showCode("ABCDEFGH"), "ABCD-EFGH", "shown in halves");
  });
  runTest("Join codes: the invited email must fit the masked one", () => {
    eq(fitsEmailHint("jane.doe@gmail.com", "ja***@gmail.com"), true, "matches");
    eq(fitsEmailHint(" Jane.Doe@Gmail.com ", "ja***@gmail.com"), true, "case and spaces");
    eq(fitsEmailHint("john@gmail.com", "ja***@gmail.com"), false, "other start");
    eq(fitsEmailHint("jane@yahoo.com", "ja***@gmail.com"), false, "other domain");
    eq(fitsEmailHint("anyone@x.com", undefined), true, "no invitation, any email");
  });
  runTest("Join codes: the answer after using one says what happens next", () => {
    eq(codeUseMessage({ kind: "invite", status: "joined", business_name: "Main" }), "You joined Main.", "joined");
    eq(
      codeUseMessage({ kind: "join", status: "already_sent", business_name: "Main" }),
      "Request already sent to Main. Wait for approval.",
      "a second request",
    );
  });
}
