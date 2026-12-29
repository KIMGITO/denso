// supabase/functions/shared/system.ts
// Which system this function runs on: the test project (Denso POS Test) or live (Denso POS).
// Test-only features (M-Pesa sandbox and test till payments, Airtel staging, Paystack sk_test_
// keys, KRA eTIMS sandbox) work on test only. Live refuses them, so pretend payments never
// become money or tax records in real data. Anything that is not clearly test counts as live.
// The app has the same check in src/config/system.ts.

/** The test Supabase project (docs/ENVIRONMENTS.md). */
export const TEST_PROJECT_REF = "alydvbkyxylthxmwsibe";

/** True for the test project and a local Supabase; false (live) for every other address. */
export function isTestSystemUrl(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (host === `${TEST_PROJECT_REF}.supabase.co`) return true;
  return host === "localhost" || host === "127.0.0.1" || host === "kong" || host === "host.docker.internal";
}

/** True when this function runs on the test system. */
export function isTestSystem(): boolean {
  return isTestSystemUrl(Deno.env.get("SUPABASE_URL") ?? "");
}

/** The words shown when live refuses a test-only feature. */
export const TEST_ONLY_MESSAGE = "Test payments and test keys only work on Denso POS Test. This is the live system, so use your real (live) keys.";

/**
 * Whether a Paystack secret key may be used here: sk_live_ everywhere, sk_test_ on test only.
 * On live, a test key would let pretend card payments unlock plans or become shop money.
 */
export function paystackKeyAllowed(secretKey: string): boolean {
  if (/^sk_live_[A-Za-z0-9]+$/.test(secretKey)) return true;
  return /^sk_test_[A-Za-z0-9]+$/.test(secretKey) && isTestSystem();
}
