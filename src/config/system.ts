// src/config/system.ts
// Which system this app talks to: the test project (Denso POS Test, `npm run dev`) or live (Denso POS).
// Test-only features (M-Pesa sandbox and test till payments, Airtel staging, Paystack sk_test_
// keys, KRA eTIMS sandbox) are shown on test only. The server refuses them on live as well
// (supabase/functions/shared/system.ts), so this only hides choices live would reject.
// Anything that is not clearly test counts as live.
import { configManager } from "../services/configManager";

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
  return host === "localhost" || host === "127.0.0.1";
}

/** True when this app talks to the test system. */
export function isTestSystem(): boolean {
  return isTestSystemUrl(configManager.getConfig().supabaseUrl);
}
