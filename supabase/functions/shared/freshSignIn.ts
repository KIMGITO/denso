// Account holders confirm it's them before paying online (owner, 2026-12-13): a payment starts only
// within 60 seconds of signing in. Guests have nothing to confirm with and never do.

export const CONFIRM_WINDOW_MS = 60_000;
/** Ways of proving who you are. A token refresh is not one. */
const SIGN_IN_METHODS = new Set(["password", "oauth", "otp", "magiclink", "recovery"]);

/**
 * Whether this person must confirm before a payment. The token must already be verified
 * (auth.getUser); `appMetadata` is the user's app_metadata, which only the server can write.
 */
export function needsConfirm(accessToken: string, appMetadata: Record<string, unknown> | undefined, nowMs: number): boolean {
  if (appMetadata?.guest === true) return false;
  try {
    const part = accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const amr = JSON.parse(atob(part)).amr as { method?: string; timestamp?: number }[] | undefined;
    const last = Math.max(0, ...(amr ?? []).filter((a) => SIGN_IN_METHODS.has(a.method ?? "")).map((a) => Number(a.timestamp) || 0));
    return nowMs - last * 1000 > CONFIRM_WINDOW_MS;
  } catch {
    return true;
  }
}
