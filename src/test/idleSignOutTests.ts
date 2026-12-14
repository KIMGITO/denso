// Sign-out after 12 hours unused (docs/superpowers/plans/2026-12-13-idle-sign-out.md).
import { IDLE_LIMIT_MS, LAST_ACTIVE_KEY, clearActivity, isIdleExpired, startIdleSignOut, takeIdleNotice } from "../services/idleSignOut";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (got !== want) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const HOUR = 60 * 60 * 1000;

/** Runs fn with a working localStorage (the test stub forgets everything). */
function withStorage(fn: (store: Map<string, string>) => void) {
  const g = global as any;
  const before = g.localStorage;
  const store = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  };
  try { fn(store); } finally { g.localStorage = before; }
}

function watch(sessionId = "s1") {
  const seen = { expired: 0, reports: 0 };
  const w = startIdleSignOut({ sessionId, onExpire: () => seen.expired++, report: () => seen.reports++ });
  return { seen, w };
}
const used = (store: Map<string, string>, hoursAgo: number, session = "s1") =>
  store.set(LAST_ACTIVE_KEY, JSON.stringify({ s: session, t: Date.now() - hoursAgo * HOUR }));

export function runIdleSignOutTests(runTest: Run) {
  runTest("Idle: the limit is 12 hours, and no record is not expired", () => {
    const t = 1_800_000_000_000;
    eq(IDLE_LIMIT_MS, 12 * HOUR, "limit");
    eq(isIdleExpired(null, t), false, "no record");
    eq(isIdleExpired(t - IDLE_LIMIT_MS + 1, t), false, "just under");
    eq(isIdleExpired(t - IDLE_LIMIT_MS - 1, t), true, "just over");
  });

  runTest("Idle: a session left 13 hours is signed out at once and nothing is reported", () => withStorage((store) => {
    used(store, 13);
    const { seen, w } = watch();
    w.noteUse(); // the first mouse move after waking must not revive it
    w.stop();
    eq(seen.expired, 1, "expired once");
    eq(seen.reports, 0, "not reported");
  }));

  runTest("Idle: a new sign-in does not inherit the old session's stale time", () => withStorage((store) => {
    used(store, 13, "old-session");
    const { seen, w } = watch("new-session");
    w.check();
    w.stop();
    eq(seen.expired, 0, "not expired");
    eq(seen.reports, 1, "the sign-in is reported");
  }));

  runTest("Idle: reopening a session used an hour ago keeps it, and reports only real use, once per 5 minutes", () => withStorage((store) => {
    used(store, 1);
    const { seen, w } = watch();
    eq(seen.reports, 0, "opening is not use");
    w.noteUse();
    w.noteUse();
    w.stop();
    eq(seen.expired, 0, "not expired");
    eq(seen.reports, 1, "reported once");
  }));

  runTest("Idle: use in another tab keeps this one signed in, and a later silence signs out", () => withStorage((store) => {
    used(store, 1);
    const { seen, w } = watch();
    used(store, 13);
    used(store, 0); // the other tab
    w.check();
    eq(seen.expired, 0, "other tab's use counts");
    used(store, 13);
    w.check();
    w.check();
    w.stop();
    eq(seen.expired, 1, "expired once");
  }));

  runTest("Idle: the sign-in screen is told once, only after an idle sign-out", () => withStorage((store) => {
    used(store, 1);
    clearActivity();
    eq(takeIdleNotice(), false, "an ordinary sign-out says nothing");
    used(store, 13);
    clearActivity();
    eq(store.has(LAST_ACTIVE_KEY), false, "time forgotten");
    eq(takeIdleNotice(), true, "told");
    eq(takeIdleNotice(), false, "only once");
  }));
}
