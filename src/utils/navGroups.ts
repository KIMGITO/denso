// Grouping helpers for the phone "More" page and the desktop sidebar: which groups a person
// sees, which group is open, and what "Recent" holds. Pure, so both menus agree and tests can
// check them (docs/superpowers/specs/2026-12-05-navigation-groups-design.md).

import { SCREEN_BY_ID, SCREEN_GROUPS, type ScreenGroup, type ScreenId } from './screens';

const FALLBACK_GROUP: ScreenGroup = 'You & the app';
export const RECENT_MAX = 4;
const HOME_ID = 'home';

/** The group a screen id sits in (ids that are not screens go to the last group). */
export function groupOf(id: string): ScreenGroup {
  return SCREEN_BY_ID.get(id as ScreenId)?.group ?? FALLBACK_GROUP;
}

/** Groups (in menu order) that hold at least one of these screens. */
export function groupsFor(ids: string[]): ScreenGroup[] {
  const present = new Set(ids.map(groupOf));
  return SCREEN_GROUPS.filter((group) => present.has(group));
}

/** The chosen group if it is still available, otherwise the first available one. */
export function pickGroup(chosen: ScreenGroup | null, available: ScreenGroup[]): ScreenGroup | null {
  if (chosen && available.includes(chosen)) return chosen;
  return available[0] ?? null;
}

/** The screens (of these ids, in the order given) that sit in one group. */
export function screensInGroup(ids: string[], group: ScreenGroup): string[] {
  return ids.filter((id) => groupOf(id) === group);
}

/**
 * Asks the desktop menu to open the group holding this screen, so its button is visible
 * (the guided tour points at menu buttons). The Sidebar listens for it.
 */
export const NAV_REVEAL_EVENT = 'isms:nav-reveal';
export function revealInNav(id: string): void {
  window.dispatchEvent(new CustomEvent<string>(NAV_REVEAL_EVENT, { detail: id }));
}

/** Newest first, no duplicates, Home never stored, at most RECENT_MAX. */
export function pushRecent(recent: string[], id: string, max: number = RECENT_MAX): string[] {
  if (id === HOME_ID) return recent;
  return [id, ...recent.filter((other) => other !== id)].slice(0, max);
}

/**
 * Reads a saved value. Empty, broken or wrong-shaped storage gives the fallback, so the menu
 * still works when the browser holds junk or blocks storage.
 */
export function parseStored<T>(raw: string | null, fallback: T): T {
  if (raw === null) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(fallback) !== Array.isArray(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}
