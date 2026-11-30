// Pending-activity badges on the side menu and the phone bar.
// A badge shows real outstanding work for that screen (from its live store), never a total of
// records. Counts above 9 show as "9+". The phone "More" button adds the real counts of the
// screens inside it (not the shown labels), and only those screens.

export const BADGE_MAX = 9;

/** Text for a count badge, or null when nothing is pending (no empty badges). */
export function badgeLabel(count: number | null | undefined): string | null {
  const n = Math.floor(Number(count) || 0);
  if (n <= 0) return null;
  return n > BADGE_MAX ? `${BADGE_MAX}+` : String(n);
}

/** Sum of the real pending counts of the given screens; each screen counted once. */
export function sumPending(counts: Readonly<Record<string, number>>, ids: readonly string[]): number {
  let total = 0;
  for (const id of new Set(ids)) total += Math.max(0, Math.floor(counts[id] || 0));
  return total;
}
