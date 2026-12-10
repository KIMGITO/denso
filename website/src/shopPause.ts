// When online ordering is paused for maintenance (20261231026). The database refuses new orders during
// a window; this only drives the notice and the disabled Place order button. Browsing keeps working.
import { create } from 'zustand';
import { fetchShopPause, ShopPause } from './api';

const EVERY_MS = 120_000;
const DAY_MS = 86_400_000;

interface PauseState {
  pause: ShopPause | null;
  started: boolean;
  start(): void;
}

export const useShopPause = create<PauseState>((set, get) => ({
  pause: null,
  started: false,
  start() {
    if (get().started || typeof window === 'undefined') return;
    set({ started: true });
    const load = async () => set({ pause: await fetchShopPause() });
    void load();
    setInterval(() => { if (document.visibilityState !== 'hidden') void load(); }, EVERY_MS);
  },
}));

/** "22:30" today, "Sat 14 Dec, 22:00" another day. */
export function pauseTime(iso: string | undefined, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false });
  return d.toDateString() === now.toDateString() ? time : `${d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}

/** True while orders can't be placed. */
export const orderingPaused = (p: ShopPause | null): boolean => !!p && p.mode !== 'open';

/** The line shown at the top of the shop, or null. Announced from 24 hours before. */
export function pauseText(p: ShopPause | null, now = new Date()): string | null {
  if (!p) return null;
  if (p.mode !== 'open') {
    const until = pauseTime(p.until, now);
    return `Online ordering is paused${until ? ` until ${until}` : ''} while we do maintenance. You can still browse.`;
  }
  if (p.upcoming && new Date(p.upcoming.starts_at).getTime() - now.getTime() < DAY_MS) {
    return `Online ordering will pause ${pauseTime(p.upcoming.starts_at, now)} to ${pauseTime(p.upcoming.ends_at, now)} for maintenance.`;
  }
  return null;
}
