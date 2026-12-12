// Test-only features (src/config/system.ts): sandbox and test-payment choices show on the test
// project and a local Supabase only; live and any unclear address count as live.
import { isTestSystemUrl, TEST_PROJECT_REF } from "../config/system";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string): void => {
  if (got !== want) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runTestSystemTests(runTest: Run): void {
  runTest("Test system: test project and local count as test, everything else as live", () => {
    eq(isTestSystemUrl(`https://${TEST_PROJECT_REF}.supabase.co`), true, "test project");
    eq(isTestSystemUrl("http://127.0.0.1:54321"), true, "local Supabase");
    eq(isTestSystemUrl("https://eotlehntswllsvzhtioy.supabase.co"), false, "live project");
    eq(isTestSystemUrl(`https://${TEST_PROJECT_REF}.supabase.co.evil.example`), false, "look-alike host");
    eq(isTestSystemUrl("https://your-project.supabase.co"), false, "placeholder");
    eq(isTestSystemUrl(""), false, "empty");
  });
}
