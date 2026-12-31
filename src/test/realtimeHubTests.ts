// Shared Realtime channels (src/services/realtimeHub.ts, 2026-12-05): one channel per table +
// filter however many screens listen, changes reach every listener, and a channel nobody listens
// to stays open for a while so coming back to a screen doesn't join again.
import { catchUpAll, closeAllTables, closeIdleTables, echoChange, isResync, listenTable, listenTables, onCatchUp, openTableCount, setHubClientForTests, type TableChange } from '../services/realtimeHub';

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string): void => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

/** Records every channel opened and removed, and lets a test send a change down one. */
function fakeClient() {
  const opened: string[] = [];
  const removed: string[] = [];
  const send = new Map<string, (change: TableChange) => void>();
  /** The status callback each channel was subscribed with, to play a join or a rejoin. */
  const status = new Map<string, (state: string) => void>();
  const client = {
    channel(name: string) {
      opened.push(name);
      const ch = {
        name,
        on(_kind: string, _opts: unknown, cb: (change: TableChange) => void) { send.set(name, cb); return ch; },
        subscribe(cb?: (state: string) => void) { if (cb) status.set(name, cb); return ch; },
      };
      return ch;
    },
    async removeChannel(ch: { name: string }) { removed.push(ch.name); return 'ok'; },
  };
  return { client, opened, removed, send, status };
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

  runTest('Realtime hub: a channel that joins again tells its listeners to catch up, the first join does not', () => {
    const fake = fakeClient();
    setHubClientForTests(fake.client as never, HOUR_MS);
    const heard: string[] = [];
    const stop = listenTable('products', 'business_id=eq.b1', (c) => heard.push(isResync(c) ? 'catch-up' : String((c.new as { id: string }).id)));
    const joined = fake.status.get(fake.opened[0]);
    joined?.('SUBSCRIBED');
    eq(heard, [], 'first join: nothing missed yet');
    joined?.('CHANNEL_ERROR');
    joined?.('SUBSCRIBED');
    eq(heard, ['catch-up'], 'after a rejoin the listener reloads once');
    fake.send.get(fake.opened[0])?.(change('p1'));
    eq(heard, ['catch-up', 'p1'], 'changes still arrive');
    stop();
    closeAllTables();
  });

  runTest('Realtime hub: catchUpAll tells every open listener and every catch-up hook once', () => {
    const fake = fakeClient();
    setHubClientForTests(fake.client as never, HOUR_MS);
    let products = 0;
    let customers = 0;
    let hook = 0;
    const stopA = listenTable('products', 'business_id=eq.b1', (c) => { if (isResync(c)) products += 1; });
    const stopB = listenTable('customers', 'business_id=eq.b1', (c) => { if (isResync(c)) customers += 1; });
    const stopHook = onCatchUp(() => { hook += 1; });
    catchUpAll();
    eq([products, customers, hook], [1, 1, 1], 'each told once');
    stopB();
    stopHook();
    catchUpAll();
    eq([products, customers, hook], [2, 1, 1], 'stopped ones are not told');
    stopA();
    closeAllTables();
  });

  runTest('Realtime hub: echoChange shows this device\'s own save to every list on that table at once', () => {
    const fake = fakeClient();
    setHubClientForTests(fake.client as never, HOUR_MS);
    const shop: string[] = [];
    const other: string[] = [];
    const elsewhere: string[] = [];
    const name = (c: TableChange) => (isResync(c) ? 'reload' : String((c.new as { id: string }).id));
    const stopA = listenTable('products', 'business_id=eq.b1', (c) => shop.push(name(c)));
    const stopB = listenTable('products', 'id=eq.p9', (c) => other.push(name(c)));
    const stopC = listenTable('customers', 'business_id=eq.b1', (c) => elsewhere.push(name(c)));
    echoChange('products', { eventType: 'INSERT', new: { id: 'p1', business_id: 'b1' }, old: {} } as unknown as TableChange);
    echoChange('products');
    eq([shop, other, elsewhere], [['p1', 'reload'], ['reload'], []], 'that table only; a row only where its filter matches');
    const b2: string[] = [];
    const stopD = listenTable('products', 'business_id=eq.b2', (c) => b2.push(name(c)));
    echoChange('products', { eventType: 'UPDATE', new: { id: 'p2', business_id: 'b1' }, old: {} } as unknown as TableChange);
    eq([shop.slice(-1), b2], [['p2'], []], 'another shop\'s list never gets the row');
    stopD();
    stopA(); stopB(); stopC();
    closeAllTables();
  });
}
