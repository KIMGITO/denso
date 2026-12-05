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

import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { getSupabase } from './supabaseClient';

export type TableChange = RealtimePostgresChangesPayload<Record<string, unknown>>;
export type TableListener = (change: TableChange) => void;

interface Entry {
  channel: RealtimeChannel;
  listeners: Set<TableListener>;
  closeTimer: ReturnType<typeof setTimeout> | null;
}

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

function open(table: string, filter: string): Entry {
  const listeners = new Set<TableListener>();
  const channel = clientOf()
    .channel(`hub:${table}:${filter}`)
    .on('postgres_changes', { event: '*', schema: 'public', table, filter }, (change: TableChange) => {
      // A copy: a listener may stop listening while being told.
      [...listeners].forEach((listener) => {
        try { listener(change); } catch (err) { console.error(`[realtime] ${table} listener failed`, err); }
      });
    })
    .subscribe();
  return { channel, listeners, closeTimer: null };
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
