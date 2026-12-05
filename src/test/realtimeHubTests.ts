// Shared Realtime channels (src/services/realtimeHub.ts, 2026-12-05): one channel per table +
// filter however many screens listen, changes reach every listener, and a channel nobody listens
// to stays open for a while so coming back to a screen doesn't join again.
import { closeAllTables, closeIdleTables, listenTable, listenTables, openTableCount, setHubClientForTests, type TableChange } from '../services/realtimeHub';

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string): void => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

/** Records every channel opened and removed, and lets a test send a change down one. */
function fakeClient() {
  const opened: string[] = [];
  const removed: string[] = [];
  const send = new Map<string, (change: TableChange) => void>();
  const client = {
    channel(name: string) {
      opened.push(name);
      const ch = {
        name,
        on(_kind: string, _opts: unknown, cb: (change: TableChange) => void) { send.set(name, cb); return ch; },
        subscribe() { return ch; },
      };
      return ch;
    },
    async removeChannel(ch: { name: string }) { removed.push(ch.name); return 'ok'; },
  };
  return { client, opened, removed, send };
}

const change = (id: string): TableChange => ({ eventType: 'INSERT', new: { id }, old: {} } as unknown as TableChange);
const HOUR_MS = 3_600_000;
/** Two mpesa tables for shop b1, plus mpesa_transactions for shop b2. */
const EXPECTED_CHANNELS = 3;

export function runRealtimeHubTests(runTest: Run): void {
  runTest('Realtime hub: two listeners on one table share one channel and both hear changes', () => {
    const fake = fakeClient();
    setHubClientForTests(fake.client as never, HOUR_MS);
    const heardA: string[] = [];
    const heardB: string[] = [];
    const stopA = listenTable('expenses', 'business_id=eq.b1', (c) => heardA.push(String((c.new as { id: string }).id)));
    const stopB = listenTable('expenses', 'business_id=eq.b1', (c) => heardB.push(String((c.new as { id: string }).id)));
    eq(fake.opened.length, 1, 'channels opened');
    fake.send.get(fake.opened[0])?.(change('x1'));
    eq([heardA, heardB], [['x1'], ['x1']], 'both listeners told');
    stopA();
    fake.send.get(fake.opened[0])?.(change('x2'));
    eq([heardA, heardB], [['x1'], ['x1', 'x2']], 'stopped listener not told');
    stopB();
    closeAllTables();
  });

  runTest('Realtime hub: a channel nobody listens to stays open and is reused, sign-out closes idle ones', () => {
    const fake = fakeClient();
    setHubClientForTests(fake.client as never, HOUR_MS);
    const stop = listenTable('payments', 'business_id=eq.b1', () => undefined);
    stop();
    stop(); // a second call does nothing
    eq([openTableCount(), fake.removed.length], [1, 0], 'still open after the last listener left');
    const again = listenTable('payments', 'business_id=eq.b1', () => undefined);
    eq(fake.opened.length, 1, 'coming back reuses the channel');
    const busy = listenTable('expenses', 'business_id=eq.b1', () => undefined);
    again();
    closeIdleTables();
    eq([openTableCount(), fake.removed], [1, ['hub:payments:business_id=eq.b1']], 'sign-out closes the idle one, keeps the busy one');
    busy();
    closeAllTables();
  });

  runTest('Realtime hub: a different filter or table is its own channel; listenTables stops all', () => {
    const fake = fakeClient();
    setHubClientForTests(fake.client as never, HOUR_MS);
    const stop = listenTables(['mpesa_transactions', 'mpesa_till_payments'], 'business_id=eq.b1', () => undefined);
    const other = listenTable('mpesa_transactions', 'business_id=eq.b2', () => undefined);
    eq(fake.opened.length, EXPECTED_CHANNELS, 'two tables + another shop');
    stop();
    other();
    closeAllTables();
    eq(fake.removed.length, EXPECTED_CHANNELS, 'all closed');
  });
}
