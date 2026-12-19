// What one phone gets for one notification (design 2026-12-19 quieter notifications).
// The database decides the level (fn_notification_push_plan); this turns it into an action.

export type Level = 'ring' | 'sound' | 'quiet' | 'off';
export type PushAction = 'ring' | 'sound' | 'silent' | 'skip';

/** A repeat of the same type to the same person within this window arrives silently. */
export const GROUP_WINDOW_MS = 120_000;
/** A device makes at most one sound in this gap. */
export const SOUND_GAP_MS = 30_000;

export function planPush(p: { level: Level; recentSameType: number; lastSoundAt: string | null; now: number }): PushAction {
  if (p.level === 'ring') return 'ring';
  if (p.level !== 'sound') return 'skip';
  if (p.recentSameType > 0) return 'silent';
  const last = p.lastSoundAt ? Date.parse(p.lastSoundAt) : NaN;
  if (Number.isFinite(last) && p.now - last < SOUND_GAP_MS) return 'silent';
  return 'sound';
}

export function groupedTitle(title: string, recentSameType: number): string {
  return recentSameType > 0 ? `${title} (+${recentSameType} more)` : title;
}
