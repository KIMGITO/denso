// Money reconciliation (supabase/migrations/20261224003_money_integrity.sql, money_reconciliation).
// The database compares the provider's records (till payments, prompts, callbacks), the sales,
// refunds, sync refusals, money balances and the books, and lists every difference. Reading it
// never changes a record: each item names the controlled action that resolves it.
import { getSupabase } from './supabaseClient';
import { toUuid } from '../utils/idUtils';

/** timing: clears by itself in the normal cycle; adjust: needs a correction; investigate: needs a person. */
export type ReconCategory = 'timing' | 'adjust' | 'investigate';

export type ReconKind =
  | 'code_not_linked' | 'unassigned' | 'not_confirmed' | 'amount_short' | 'wrong_sale' | 'prompt_unmatched'
  | 'refund_owed' | 'refund_failed' | 'sync_refused' | 'callback_failed' | 'callback_unmatched' | 'callback_rejected'
  | 'books_error' | 'balance_differs';

export interface ReconItem {
  readonly kind: ReconKind;
  readonly category: ReconCategory;
  readonly id: string;
  readonly amount: number | null;
  readonly at: string | null;
  readonly code: string | null;
  readonly payer: string | null;
  readonly saleId: string | null;
  readonly saleRef: string | null;
  readonly otherSaleId: string | null;
  readonly otherSaleRef: string | null;
  readonly tillPaymentId: string | null;
  readonly creditNoteId: string | null;
  readonly number: string | null;
  readonly method: string | null;
  readonly note: string | null;
  readonly ref: string | null;
  readonly total: number | null;
  readonly proven: number | null;
  readonly books: number | null;
  readonly app: number | null;
  readonly attempts: number | null;
}

export interface Reconciliation {
  readonly items: readonly ReconItem[];
  /** Safaricom sends this till's confirmations; without them an M-Pesa code can't be checked here. */
  readonly tillFeed: boolean;
  /** Repeat deliveries Safaricom made in 30 days: each stored and processed once. */
  readonly duplicateCallbacks: number;
  readonly checkedAt: string;
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));
const str = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));

export async function loadReconciliation(businessId: string): Promise<Reconciliation> {
  const { data, error } = await getSupabase().rpc('money_reconciliation', { p_business_id: toUuid(businessId) });
  if (error) throw error;
  const r = (data || {}) as { items?: Record<string, unknown>[]; tillFeed?: boolean; duplicateCallbacks?: number; checkedAt?: string };
  return {
    items: (r.items || []).map((i: Record<string, unknown>): ReconItem => ({
      kind: String(i.kind) as ReconKind,
      category: String(i.category) as ReconCategory,
      id: String(i.id ?? ''),
      amount: num(i.amount), at: str(i.at), code: str(i.code), payer: str(i.payer),
      saleId: str(i.saleId), saleRef: str(i.saleRef), otherSaleId: str(i.otherSaleId), otherSaleRef: str(i.otherSaleRef),
      tillPaymentId: str(i.tillPaymentId), creditNoteId: str(i.creditNoteId), number: str(i.number),
      method: str(i.method), note: str(i.note), ref: str(i.ref),
      total: num(i.total), proven: num(i.proven), books: num(i.books), app: num(i.app), attempts: num(i.attempts),
    })),
    tillFeed: !!r.tillFeed,
    duplicateCallbacks: Number(r.duplicateCallbacks || 0),
    checkedAt: String(r.checkedAt || new Date().toISOString()),
  };
}

/** What each kind of difference is, and how it is resolved. Plain words for the owner. */
export const RECON_KIND: Record<ReconKind, { title: string; fix: string }> = {
  code_not_linked: { title: 'Money received, its code is on a sale but not linked', fix: 'Link it to that sale. No money moves: the sale already counted it.' },
  unassigned: { title: 'Money received, not given to a sale or customer', fix: 'Open it and give it to the sale or customer it is for.' },
  not_confirmed: { title: 'M-Pesa sale not confirmed by Safaricom', fix: 'Check the M-Pesa statement for the code. It links by itself when Safaricom\'s record arrives. Not there: the sale was not paid.' },
  amount_short: { title: 'M-Pesa sale confirmed for less than its total', fix: 'Find the rest on the statement and give it to the sale, or collect it from the customer.' },
  wrong_sale: { title: 'Money given to a different sale than the one its code was typed on', fix: 'Move it to the sale that carries the code.' },
  prompt_unmatched: { title: 'Paid prompt could not be matched to its sale', fix: 'Resolve it under Prompt exceptions.' },
  refund_owed: { title: 'Refund agreed, not paid out yet', fix: 'Pay it, then record the account and the code of the money sent back.' },
  refund_failed: { title: 'Refund payout failed', fix: 'Pay it again (any account) and record the code. It stays owed until then.' },
  sync_refused: { title: 'Offline sale refused by the server', fix: 'On the device that made it, open the red bar: fix the payment code or drop the sale with a reason.' },
  callback_failed: { title: 'Safaricom message failed to process', fix: 'Retried automatically for 3 days.' },
  callback_unmatched: { title: 'Safaricom message for a prompt not found yet', fix: 'Retried automatically for 3 days.' },
  callback_rejected: { title: 'Safaricom message rejected', fix: 'Compare with the M-Pesa statement; record the money by hand if it is real.' },
  books_error: { title: 'A record could not be posted to the books', fix: 'Retry the books. If it fails again, report the problem.' },
  balance_differs: { title: 'Payments balance differs from the books', fix: 'Count the money and record the count in Finance > Books > Checks.' },
};

export const RECON_CATEGORY: Record<ReconCategory, { label: string; cls: string }> = {
  timing: { label: 'Clears by itself', cls: 'bg-sky-500/10 text-sky-700 dark:text-sky-300' },
  adjust: { label: 'Needs a correction', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  investigate: { label: 'Needs a person', cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300' },
};

const DAY_MS = 86_400_000;
/** Aging buckets (days): up to CURRENT is normal, then aging, overdue, and stale after OVERDUE. */
const AGE = { CURRENT: 30, AGING: 60, OVERDUE: 90 } as const;

/** Days since `iso` (0 for today), for the aging column. */
export function ageDays(iso: string | null, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY_MS)) : null;
}

/** Reconciliation aging buckets: current, aging, overdue, stale. */
export function ageBucket(days: number | null): string {
  if (days === null) return '';
  if (days === 0) return 'today';
  if (days <= AGE.CURRENT) return `${days} d`;
  if (days <= AGE.AGING) return `${days} d   aging`;
  if (days <= AGE.OVERDUE) return `${days} d   overdue`;
  return `${days} d   stale`;
}
