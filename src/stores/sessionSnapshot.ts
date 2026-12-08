// The last signed-in view of the account (who, which business, team, permissions), kept on
// this device so a signed-in person can open the app with no internet. It holds no secrets:
// the sign-in token stays where Supabase keeps it. Removed at sign-out.

const KEY = "kkm_session_snapshot_v1";

export interface SessionSnapshot {
  authUserId: string;
  savedAt: string;
  state: Record<string, unknown>;
}

export function saveSessionSnapshot(authUserId: string, state: Record<string, unknown>): void {
  try {
    const snapshot: SessionSnapshot = { authUserId, savedAt: new Date().toISOString(), state };
    localStorage.setItem(KEY, JSON.stringify(snapshot));
  } catch {
    // Storage full or blocked: starting offline just isn't available then.
  }
}

export function loadSessionSnapshot(authUserId: string): SessionSnapshot | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionSnapshot;
    return parsed.authUserId === authUserId && parsed.state && typeof parsed.state === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function clearSessionSnapshot(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
