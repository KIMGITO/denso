// A refresh timer that rests while the app is hidden (minimised, another tab, phone screen off).
//
// Every request the app makes is a log line on the server (API gateway + PostgREST), and the
// project's log allowance was nearly used up by timers firing on screens nobody was looking at
// (2026-12-05). Screens that need fresh data when they come back already reload on
// 'visibilitychange' / 'focus'; this only skips the ticks in between.

/** Runs `fn` every `ms` while the page is visible. Returns the stop function. */
export function everyWhileVisible(fn: () => void, ms: number): () => void {
  const id = setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    fn();
  }, ms);
  return () => clearInterval(id);
}
