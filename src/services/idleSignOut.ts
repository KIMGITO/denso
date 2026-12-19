// Sign-out after 12 hours unused (owner, 2026-12-13). "Used" is a tap, click, key press or scroll;
// background refreshes, the online heartbeat and notifications don't count. The time is kept with
// the session it belongs to, so a new sign-in never inherits an old session's silence.

export const IDLE_LIMIT_MS = 12 * 60 * 60 * 1000;
export const LAST_ACTIVE_KEY = "kkm_last_active_v1";
const NOTICE_KEY = "kkm_signed_out_idle";
export const IDLE_NOTICE = "Session expired. Please sign in again.";

const CHECK_EVERY_MS = 60_000;
const REPORT_EVERY_MS = 5 * 60_000;
const EVENTS = ["pointerdown", "keydown", "wheel", "touchmove"] as const;

interface Stamp { s: string; t: number }

function read(): Stamp | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_ACTIVE_KEY) ?? "null");
    return v && typeof v.t === "number" ? { s: String(v.s ?? ""), t: v.t } : null;
  } catch {
    return null;
  }
}
function write(s: string): void {
  try { localStorage.setItem(LAST_ACTIVE_KEY, JSON.stringify({ s, t: Date.now() })); } catch { /* storage full or blocked */ }
}

export const isIdleExpired = (last: number | null, now: number): boolean => last !== null && now - last > IDLE_LIMIT_MS;

/** Called when signing out, for any reason: forget the time, and remember to say why if it ran out. */
export function clearActivity(): void {
  const stamp = read();
  try {
    if (isIdleExpired(stamp?.t ?? null, Date.now())) localStorage.setItem(NOTICE_KEY, "1");
    localStorage.removeItem(LAST_ACTIVE_KEY);
  } catch { /* nothing to forget */ }
}

/** True once after an idle sign-out, for the sign-in screen. */
export function takeIdleNotice(): boolean {
  try {
    if (localStorage.getItem(NOTICE_KEY) !== "1") return false;
    localStorage.removeItem(NOTICE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** The session id inside an access token, or "" when it can't be read. */
export function sessionIdOf(accessToken: string | null | undefined): string {
  try {
    const part = String(accessToken).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return String(JSON.parse(atob(part)).session_id ?? "");
  } catch {
    return "";
  }
}

export interface IdleWatch { check(): void; noteUse(): void; stop(): void }

/**
 * Watches one signed-in session. Checks at once, every minute and on coming back to the front.
 * `report` tells the server about real use, at most once every 5 minutes.
 */
export function startIdleSignOut(opts: { sessionId: string; onExpire: () => void; report: () => void }): IdleWatch {
  const { sessionId, onExpire, report } = opts;
  let done = false;
  let reportedAt = 0;

  /** The stored time, if it is this session's (an unreadable id counts as the same session). */
  const mine = (): number | null => {
    const stamp = read();
    if (!stamp || (stamp.s && sessionId && stamp.s !== sessionId)) return null;
    return stamp.t;
  };
  const expired = (): boolean => {
    if (!done && isIdleExpired(mine(), Date.now())) {
      done = true;
      onExpire();
    }
    return done;
  };
  const tell = () => {
    if (Date.now() - reportedAt < REPORT_EVERY_MS) return;
    reportedAt = Date.now();
    report();
  };
  const check = () => { expired(); };
  const noteUse = () => {
    // Checked first: the first mouse move after a night's sleep must not revive the session.
    if (expired()) return;
    write(sessionId);
    tell();
  };

  // A new sign-in (or the first run after updating) starts counting now.
  if (mine() === null) noteUse();
  else check();

  const onVisible = () => { if (document.visibilityState === "visible") check(); };
  const listening = typeof window !== "undefined" && typeof document !== "undefined" && typeof window.addEventListener === "function";
  if (listening) {
    EVENTS.forEach((e) => window.addEventListener(e, noteUse, { capture: true, passive: true }));
    document.addEventListener("visibilitychange", onVisible);
  }
  const timer = setInterval(check, CHECK_EVERY_MS);

  return {
    check,
    noteUse,
    stop() {
      done = true;
      clearInterval(timer);
      if (listening) {
        EVENTS.forEach((e) => window.removeEventListener(e, noteUse, { capture: true }));
        document.removeEventListener("visibilitychange", onVisible);
      }
    },
  };
}
