// One shared Realtime channel per table + filter, for the whole app.
//
// Before 2026-12-05 every screen and store opened its own channel, most with a random name, and
// closed it on unmount. Each open is a join on the Realtime server (a publication check in the
// database and log lines), so moving between screens meant leave + join again: ~54,000 joins on
// live in a month, and the same table followed by 2-3 channels per device.
//
// Now: listenTable() adds a listener to the one channel for that table + filter (opening it the
// first time). When the last listener leaves, the channel stays open for LINGER_MS, so coming
// back to a screen reuses it. Sign-out closes the idle ones at once (closeIdleTables).
//
// A channel can't take new listeners after subscribe() (realtime-js throws), so the channel
// itself has one listener that hands each change to every current listener.
//
// Catching up (2026-12-31): changes made while a channel was away (phone asleep, app in the
// background, network gone) are never sent again, so a list stayed old until the app was
// reloaded. Now a listener is told to catch up (a change for which isResync() is true; it reloads
// what it shows) when its channel joins again, when the network comes back and when the app comes
// back after CATCH_UP_AFTER_HIDDEN_MS out of sight. Followers that are not on a hub channel use
// onCatchUp().

import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { getSupabase } from './supabaseClient';

export type TableChange = RealtimePostgresChangesPayload<Record<string, unknown>>;
export type TableListener = (change: TableChange) => void;

interface Entry {
  channel: RealtimeChannel;
  listeners: Set<TableListener>;
  closeTimer: ReturnType<typeof setTimeout> | null;
  /** Has joined once: a later join is a rejoin, after which changes may have been missed. */
  joined: boolean;
}

/** The change a listener gets when it should reload instead (see isResync). */
const RESYNC = { eventType: 'RESYNC', schema: 'public', table: '', commit_timestamp: '', errors: null, new: {}, old: {} } as unknown as TableChange;

/** True for the "catch up" signal: changes may have been missed, reload what you show. */
export const isResync = (change: TableChange): boolean => (change.eventType as string) === 'RESYNC';

/** Out of sight at least this long before coming back reloads the open lists. */
const CATCH_UP_AFTER_HIDDEN_MS = 30_000;
/** Two catch-ups closer than this are one (the network and the screen often come back together). */
const CATCH_UP_GAP_MS = 3_000;

/** How long a channel nobody listens to stays open, in case a screen comes straight back. */
const LINGER_MS = 60_000;

const entries = new Map<string, Entry>();

/** The client the hub opens channels on; tests swap in a stand-in (setHubClientForTests). */
type ChannelClient = Pick<ReturnType<typeof getSupabase>, 'channel' | 'removeChannel'>;
let clientOf = (): ChannelClient => getSupabase();
let lingerMs = LINGER_MS;

/** For tests: a stand-in client and a shorter linger. */
export function setHubClientForTests(client: ChannelClient, linger = LINGER_MS): void {
  closeAllTables();
  clientOf = () => client;
  lingerMs = linger;
}

const keyOf = (table: string, filter: string): string => `${table}|${filter}`;

function tell(table: string, listeners: Set<TableListener>, change: TableChange): void {
  // A copy: a listener may stop listening while being told.
  [...listeners].forEach((listener) => {
    try { listener(change); } catch (err) { console.error(`[realtime] ${table} listener failed`, err); }
  });
}

function open(table: string, filter: string): Entry {
  const listeners = new Set<TableListener>();
  const entry = { listeners, closeTimer: null, joined: false } as Omit<Entry, 'channel'> as Entry;
  entry.channel = clientOf()
    .channel(`hub:${table}:${filter}`)
    .on('postgres_changes', { event: '*', schema: 'public', table, filter }, (change: TableChange) => tell(table, listeners, change))
    .subscribe((state: string) => {
      if (state !== 'SUBSCRIBED') return;
      if (entry.joined) tell(table, listeners, RESYNC);
      entry.joined = true;
    });
  return entry;
}

function close(key: string): void {
  const entry = entries.get(key);
  if (!entry) return;
  if (entry.closeTimer) clearTimeout(entry.closeTimer);
  entries.delete(key);
  void clientOf().removeChannel(entry.channel);
}

/**
 * Calls `listener` on every insert, update and delete of `table` rows matching `filter`
 * (a Realtime filter such as `business_id=eq.<uuid>`; always give one, so the server only checks
 * this shop's rows). Returns the stop function.
 */
export function listenTable(table: string, filter: string, listener: TableListener): () => void {
  const key = keyOf(table, filter);
  const entry = entries.get(key) ?? open(table, filter);
  entries.set(key, entry);
  if (entry.closeTimer) {
    clearTimeout(entry.closeTimer);
    entry.closeTimer = null;
  }
  entry.listeners.add(listener);

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    entry.listeners.delete(listener);
    if (entry.listeners.size > 0 || entries.get(key) !== entry) return;
    entry.closeTimer = setTimeout(() => close(key), lingerMs);
  };
}

/** Same as listenTable for several tables with one filter; one stop function for all. */
export function listenTables(tables: readonly string[], filter: string, listener: TableListener): () => void {
  const stops = tables.map((table) => listenTable(table, filter, listener));
  return () => stops.forEach((stop) => stop());
}

/** False when `filter` (column=eq.value) names a column the row has with another value. */
function rowMatches(filter: string, change: TableChange): boolean {
  const m = /^([a-z_]+)=eq\.(.+)$/.exec(filter);
  if (!m) return true;
  const row = (change.new && Object.keys(change.new).length ? change.new : change.old) as Record<string, unknown>;
  if (!row || !(m[1] in row)) return true;
  return String(row[m[1]]).toLowerCase() === m[2].toLowerCase();
}

/**
 * This device saved something: show it on every list of `table` now instead of waiting for the
 * change to come back from the server (it still does; applying it again changes nothing). With a
 * row (the saved row, as the database returned it) a list puts it in place; without one each list
 * reloads. A row only reaches lists whose filter it matches.
 */
export function echoChange(table: string, change?: TableChange): void {
  entries.forEach((entry, key) => {
    const at = key.indexOf('|');
    if (key.slice(0, at) !== table) return;
    if (change && !rowMatches(key.slice(at + 1), change)) return;
    tell(table, entry.listeners, change ?? RESYNC);
  });
}

const catchUpHooks = new Set<() => void>();
let lastCatchUp = 0;

/**
 * For a follower with its own channel (not listenTable): `reload` runs on each catch-up (network
 * back, app back after a while). Returns the stop function.
 */
export function onCatchUp(reload: () => void): () => void {
  catchUpHooks.add(reload);
  return () => { catchUpHooks.delete(reload); };
}

/** Tells every open listener and catch-up hook to reload once. */
export function catchUpAll(): void {
  lastCatchUp = Date.now();
  entries.forEach((entry, key) => tell(key.split('|')[0], entry.listeners, RESYNC));
  [...catchUpHooks].forEach((reload) => {
    try { reload(); } catch (err) { console.error('[realtime] catch-up failed', err); }
  });
}

function catchUpSoon(): void {
  if (Date.now() - lastCatchUp < CATCH_UP_GAP_MS) return;
  catchUpAll();
}

// The network coming back, or the app coming back into view after a while, reloads what is open.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  let hiddenAt = 0;
  window.addEventListener('online', catchUpSoon);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    if (hiddenAt && Date.now() - hiddenAt >= CATCH_UP_AFTER_HIDDEN_MS) catchUpSoon();
    hiddenAt = 0;
  });
}

/** Closes every shared channel now (tests). */
export function closeAllTables(): void {
  [...entries.keys()].forEach(close);
}

/**
 * Sign-out: closes the channels nobody listens to now instead of letting them linger. Channels a
 * store still listens on stay open; supabase-js moves them to the next user's token at sign-in,
 * as before the hub existed.
 */
export function closeIdleTables(): void {
  [...entries.entries()].filter(([, entry]) => entry.listeners.size === 0).forEach(([key]) => close(key));
}

/** For tests: how many channels are open. */
export function openTableCount(): number {
  return entries.size;
}
