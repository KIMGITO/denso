// src/services/offline/salesOutbox.ts
// Sales made while offline wait here, on the device, until they reach the server.
//
// Kept in localStorage so they survive the app being closed or the phone restarting.
// Each sale carries a reference_id, and the database refuses a second sale with the
// same one, so sending a sale again after a dropped connection never counts it twice.
//
// Two states (20261224003):
//   waiting          - not sent yet, or the connection dropped. Sent again automatically.
//   needs_attention  - the server refused it (a wrong or used payment code, say). Still kept and
//                      retried, and reported to the server so the business sees it in
//                      Payments > Reconcile, not only on this phone. The cashier can fix its
//                      payment code, or drop it with a reason (logged on the server).

import { networkService } from "../networkService";
import type { Transaction } from "../../types";
import { SupabaseService } from "../supabaseService";
import { parseMaintenanceError } from "../../utils/maintenance";
import { useMaintenanceStore } from "../../stores/maintenanceStore";

const STORAGE_KEY = "kaykays.offline.sales.v1";

export type QueuedSaleState = 'waiting' | 'needs_attention';

export interface QueuedSale {
  tx: Transaction;
  queuedAt: string;
  attempts: number;
  lastError?: string;
  /** Missing on sales queued by older versions: read as 'waiting'. */
  state?: QueuedSaleState;
}

/** True when the server refused this sale (it will not go through by itself). */
export const needsAttention = (q: QueuedSale): boolean => q.state === 'needs_attention';

export interface FlushResult {
  synced: Array<{ queued: Transaction; saved: any }>;
  failed: number;
  remaining: number;
}

type Listener = (queue: QueuedSale[]) => void;
const listeners = new Set<Listener>();
let flushing: Promise<FlushResult> | null = null;

function read(): QueuedSale[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(queue: QueuedSale[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch (err) {
    // Storage full or blocked: the sale would be lost on restart, so say so loudly.
    console.error("[salesOutbox] Could not save the offline sales queue:", err);
  }
  listeners.forEach((fn) => fn(queue));
}

/** True when an error means "couldn't reach the server", as opposed to the server refusing. */
export function isNetworkError(err: any): boolean {
  // Only an explicit "offline": some environments leave onLine undefined
  if (!networkService.isOnline()) return true;
  const text = `${err?.message || ""} ${err?.name || ""}`.toLowerCase();
  return /failed to fetch|network|load failed|timeout|timed out|fetch error|offline/.test(text);
}

export const salesOutbox = {
  list(): QueuedSale[] {
    return read();
  },

  count(): number {
    return read().length;
  },

  /** Adds a sale to the queue (once per reference). */
  add(tx: Transaction): void {
    const queue = read();
    if (queue.some((q) => q.tx.referenceId === tx.referenceId)) return;
    write([...queue, { tx: { ...tx, status: "Offline_Pending" }, queuedAt: new Date().toISOString(), attempts: 0 }]);
  },

  /**
   * Puts a customer on a sale that is still waiting to sync, so the server awards the points
   * when it arrives. Returns the updated sale, or null when it is no longer queued or is
   * being sent right now (the caller should retry once it has synced).
   */
  setCustomer(referenceId: string, customer: { id: string; name: string }): Transaction | null {
    if (flushing) return null;
    const queue = read();
    const entry = queue.find((q) => q.tx.referenceId === referenceId);
    if (!entry) return null;
    const tx = { ...entry.tx, customerId: customer.id, customerName: customer.name };
    write(queue.map((q) => (q === entry ? { ...q, tx } : q)));
    return tx;
  },

  /**
   * Corrects the payment code of a refused sale (typed wrong while offline) and sends it again
   * on the next sync. Only before the server has it: a saved sale's code can't change.
   */
  fixPaymentCode(referenceId: string, code: string): boolean {
    if (flushing) return false;
    const queue = read();
    const entry = queue.find((q) => q.tx.referenceId === referenceId);
    if (!entry) return false;
    write(queue.map((q) => (q === entry
      ? { ...q, tx: { ...q.tx, paymentRef: code.trim().toUpperCase().replace(/\s+/g, '') || undefined }, state: 'waiting' as const, lastError: undefined }
      : q)));
    return true;
  },

  /**
   * Drops a refused sale for good, with a reason kept on the server (who, when, why). It never
   * counted on the server, so no money, books or stock move. Needs the connection.
   */
  async discard(referenceId: string, reason: string): Promise<void> {
    const entry = read().find((q) => q.tx.referenceId === referenceId);
    if (!entry) return;
    await SupabaseService.discardSaleSyncIssue(entry.tx, reason);
    write(read().filter((q) => q.tx.referenceId !== referenceId));
  },

  /** Calls `fn` now and on every change. Returns an unsubscribe function. */
  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    fn(read());
    return () => listeners.delete(fn);
  },

  /**
   * Sends queued sales to the server, oldest first. Stops at the first network failure
   * (the rest will fail too); a sale the server refuses stays queued with its error
   * so nothing is silently dropped. Concurrent calls share one run.
   */
  flush(): Promise<FlushResult> {
    if (flushing) return flushing;
    flushing = (async () => {
      const result: FlushResult = { synced: [], failed: 0, remaining: 0 };
      // During a maintenance window nothing can be saved: the sales wait, untouched, until it ends.
      if (useMaintenanceStore.getState().blocked()) {
        result.remaining = read().length;
        return result;
      }
      for (const entry of read()) {
        try {
          const saved = await SupabaseService.syncOfflineSale(entry.tx);
          // (A sale reported as refused earlier closes its server issue when it arrives.)
          write(read().filter((q) => q.tx.referenceId !== entry.tx.referenceId));
          result.synced.push({ queued: entry.tx, saved });
        } catch (err: any) {
          result.failed++;
          write(
            read().map((q) =>
              q.tx.referenceId === entry.tx.referenceId
                ? { ...q, attempts: q.attempts + 1, lastError: String(err?.message || err).slice(0, 200) }
                : q,
            ),
          );
          // Network down, or a maintenance window started: the rest would fail the same way. Not refused.
          if (isNetworkError(err) || parseMaintenanceError(err?.message)) break;
          // Refused by the server: say so on this phone and to the business.
          const message = String(err?.message || err).slice(0, 200);
          write(read().map((q) => (q.tx.referenceId === entry.tx.referenceId ? { ...q, state: 'needs_attention' as const } : q)));
          void SupabaseService.reportSaleSyncIssue(entry.tx, message).catch((e) =>
            console.error('[salesOutbox] Could not report the refused sale:', e?.message ?? e));
        }
      }
      result.remaining = read().length;
      return result;
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  },
};
