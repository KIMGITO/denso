// Payments > Unclaimed > Reconcile: every difference between what the provider says, the sales,
// refunds, money balances and the books, grouped by kind, with its category, age and the action
// that resolves it. Nothing is changed to make figures match: each action is one controlled,
// logged step (link a payment, pay out a refund, mark a payout failed, retry the books).
import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { RefreshCw, Link2, Banknote, XCircle, CheckCircle2 } from 'lucide-react';
import { useBusinessStore } from '../../stores/businessStore';
import { useAppStore } from '../../stores/appStore';
import { MpesaRepository } from '../../services/repositories';
import { completeRefund, failRefund, MONEY_METHODS, REFUND_EVENT, type MoneyMethod } from '../../services/salesDocs';
import { retryErrors } from '../../services/accounting';
import {
  loadReconciliation, RECON_KIND, RECON_CATEGORY, ageDays, ageBucket,
  type Reconciliation, type ReconItem, type ReconKind,
} from '../../services/reconciliation';
import { formatMoney } from '../../utils/money';
import { toUserMessage } from '../../utils/userError';
import { TextInput } from '../shared/Input';
import SearchableDropdown from '../SearchableDropdown';

const btn = 'min-h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40';
/** Kinds shown first: the ones that need someone. */
const ORDER: readonly ReconKind[] = [
  'refund_failed', 'refund_owed', 'sync_refused', 'code_not_linked', 'wrong_sale', 'amount_short', 'balance_differs',
  'books_error', 'unassigned', 'not_confirmed', 'prompt_unmatched', 'callback_rejected', 'callback_failed', 'callback_unmatched',
];

/** One line: who, how much, which code or sale. */
function itemLine(i: ReconItem): string {
  const who = i.payer || i.number || i.ref || i.method || '';
  const money = i.amount === null ? '' : formatMoney(i.amount);
  const head = [who, money].filter(Boolean).join(' : ');
  const code = i.code ? ` — ${i.code}` : '';
  const sale = i.saleRef ? `   sale ${i.saleRef}` : '';
  return `${head}${code}${sale}`;
}

/** Everything known about an item, for the tooltip and the tap-to-view line. */
function itemDetails(i: ReconItem): string {
  return [
    i.at
      ? new Date(i.at).toLocaleString('en-KE', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '',
    i.total !== null && i.proven !== null
      ? `Sale ${formatMoney(i.total)}, proven ${formatMoney(i.proven)}`
      : '',
    i.books !== null && i.app !== null
      ? `Books ${formatMoney(i.books)}, Payments screen ${formatMoney(i.app)}`
      : '',
    i.otherSaleRef ? `Code typed on sale ${i.otherSaleRef}` : '',
    i.attempts !== null ? `Tried ${i.attempts}×` : '',
    i.note || '',
  ]
    .filter(Boolean)
    .join('   ');
}

export default function ReconcilePanel({ onOpenPayment }: {
  /** Opens a till payment on the Till payments tab. */
  readonly onOpenPayment: (tillPaymentId: string) => void;
}): ReactElement {
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const { showToast, currentEmployee } = useAppStore();
  const [data, setData] = useState<Reconciliation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<MoneyMethod>('M-Pesa');
  const [payCode, setPayCode] = useState('');
  const [failNote, setFailNote] = useState('');

  const load = useCallback(async (): Promise<void> => {
    if (!businessId) return;
    setError(null);
    try {
      setData(await loadReconciliation(businessId));
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the reconciliation.'));
    }
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);

  const groups = useMemo(() => {
    const items = data?.items || [];
    return ORDER
      .map((k) => ({ kind: k, items: items.filter((i) => i.kind === k) }))
      .filter((g) => g.items.length > 0);
  }, [data]);

  const counts = useMemo(() => (data?.items || []).reduce(
    (c, i) => ({ ...c, [i.category]: c[i.category] + 1 }),
    { timing: 0, adjust: 0, investigate: 0 },
  ), [data]);

  /** Runs one action, shows what happened, and reloads (the list is the truth, not the screen). */
  const run = async (label: string, fn: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    try {
      await fn();
      showToast('Reconcile', label, undefined, 'success');
      setOpenId(null);
      setPayCode('');
      setFailNote('');
      await load();
    } catch (e) {
      showToast('Reconcile', toUserMessage(e, 'Could not save. Nothing was changed.'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };
  const by = currentEmployee?.name || 'Staff';

  const actions = (i: ReconItem): ReactElement | null => {
    if (i.kind === 'code_not_linked' && i.tillPaymentId && i.saleId && i.amount) {
      return (
        <button type="button" className={`${btn} bg-emerald-600 text-white`} disabled={busy}
          onClick={() => void run(`Linked to sale ${i.saleRef}.`, () => MpesaRepository.allocateTillPayment(i.tillPaymentId!, i.saleId!, i.amount!, by))}>
          <Link2 size={13} /> Link to sale {i.saleRef}
        </button>
      );
    }
    if (i.kind === 'wrong_sale' && i.tillPaymentId && i.otherSaleId && i.amount) {
      return (
        <button type="button" className={`${btn} ring-1 ring-app-border`} disabled={busy}
          onClick={() => void run(`Moved to sale ${i.otherSaleRef}.`, async () => {
            await MpesaRepository.handleTillPayment(i.tillPaymentId!, 'reopen', { note: `Code typed on sale ${i.otherSaleRef}`, handledBy: by });
            await MpesaRepository.allocateTillPayment(i.tillPaymentId!, i.otherSaleId!, i.amount!, by);
          })}>
          <Link2 size={13} /> Move to sale {i.otherSaleRef}
        </button>
      );
    }
    if (i.kind === 'unassigned' && i.tillPaymentId) {
      return <button type="button" className={`${btn} ring-1 ring-app-border`} onClick={() => onOpenPayment(i.tillPaymentId!)}>Open</button>;
    }
    if (i.kind === 'books_error' && businessId) {
      return (
        <button type="button" className={`${btn} ring-1 ring-app-border`} disabled={busy}
          onClick={() => void run('Books retried.', () => retryErrors(businessId))}>
          <RefreshCw size={13} /> Retry the books
        </button>
      );
    }
    if ((i.kind === 'refund_owed' || i.kind === 'refund_failed') && i.creditNoteId) {
      if (openId !== i.id) {
        return (
          <button type="button" className={`${btn} bg-emerald-600 text-white`}
            onClick={() => { setOpenId(i.id); setPayMethod((i.method as MoneyMethod) || 'M-Pesa'); setPayCode(''); setFailNote(''); }}>
            <Banknote size={13} /> Pay out
          </button>
        );
      }
      return (
        <div className="w-full flex flex-col gap-2 pt-1">
          <div className="grid gap-2 sm:grid-cols-2">
            <SearchableDropdown items={MONEY_METHODS.map((m) => ({ id: m, label: m }))} selectedValue={payMethod}
              onChange={(v) => setPayMethod(v as MoneyMethod)} placeholder="Paid from" />
            <TextInput value={payCode} onChange={(e) => setPayCode(e.target.value)} disabled={payMethod === 'Cash'}
              placeholder={payMethod === 'Cash' ? 'Cash needs no code' : `Code of the ${payMethod} money sent`}
              inputClassName="uppercase tracking-wide" autoComplete="off" spellCheck={false} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${btn} bg-emerald-600 text-white`} disabled={busy || (payMethod !== 'Cash' && !payCode.trim())}
              onClick={() => void run(`Refund ${i.number} paid by ${payMethod}.`, async () => { await completeRefund(i.creditNoteId!, payMethod, payCode); window.dispatchEvent(new Event(REFUND_EVENT)); })}>
              <CheckCircle2 size={13} /> Paid {formatMoney(i.amount ?? 0)} from {payMethod}
            </button>
            <TextInput value={failNote} onChange={(e) => setFailNote(e.target.value)} placeholder="Or: what went wrong" className="flex-1 min-w-[10rem]" />
            <button type="button" className={`${btn} ring-1 ring-red-500/40 text-red-600`} disabled={busy || !failNote.trim()}
              onClick={() => void run(`Refund ${i.number} marked failed. It is still owed.`, () => failRefund(i.creditNoteId!, failNote))}>
              <XCircle size={13} /> Payout failed
            </button>
            <button type="button" className={`${btn}`} onClick={() => setOpenId(null)}>Cancel</button>
          </div>
        </div>
      );
    }
    return null;
  };

  if (error) {
    return (
      <div className="rounded-lg border border-app-border p-4 text-sm">
        <p className="text-red-600 dark:text-red-400">{error}</p>
        <button type="button" className={`${btn} ring-1 ring-app-border mt-2`} onClick={() => void load()}><RefreshCw size={13} /> Try again</button>
      </div>
    );
  }
  if (!data) return <p className="text-sm text-app-text-muted p-4">Checking…</p>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(Object.keys(RECON_CATEGORY) as (keyof typeof RECON_CATEGORY)[]).map((c) => (
          <span key={c} className={`px-2 py-1 rounded font-semibold ${RECON_CATEGORY[c].cls}`}>{RECON_CATEGORY[c].label}: {counts[c]}</span>
        ))}
        <span className="text-app-text-muted">
          {data.duplicateCallbacks > 0 ? `${data.duplicateCallbacks} repeat Safaricom messages ignored (each counted once). ` : ''}
          {data.tillFeed ? '' : 'Safaricom is not sending this till\'s confirmations, so M-Pesa codes can\'t be checked here. '}
          Checked {new Date(data.checkedAt).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}.
        </span>
        <button type="button" className={`${btn} ring-1 ring-app-border ml-auto`} disabled={busy} onClick={() => void load()}>
          <RefreshCw size={13} /> Check again
        </button>
      </div>

      {groups.length === 0 && (
        <p className="rounded-lg border border-app-border p-4 text-sm text-app-text-muted">
          Everything agrees: every payment is linked, no refund is owed, and the Payments balances match the books.
        </p>
      )}

      {groups.map((g) => (
        <section key={g.kind} className="rounded-lg border border-app-border">
          <header className="px-3 py-2 border-b border-app-border/60">
            <h3 className="text-sm font-semibold text-app-text">{RECON_KIND[g.kind].title} <span className="text-app-text-muted font-normal">({g.items.length})</span></h3>
            <p className="text-[11px] text-app-text-muted">{RECON_KIND[g.kind].fix}</p>
          </header>
          <ul className="divide-y divide-app-border/60">
            {g.items.map((i) => {
              const details = itemDetails(i);
              const shown = openId === i.id;
              return (
                <li
                  key={`${i.kind}-${i.id}`}
                  className="px-3 py-2 flex flex-wrap items-center gap-2"
                >
                  <button
                    type="button"
                    title={details}
                    onClick={() => setOpenId(shown ? null : i.id)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="block text-sm text-app-text truncate">
                      {itemLine(i)}
                    </span>
                    <span className="block text-[11px] text-app-text-muted">
                      <span
                        className={`inline-block mr-1.5 px-1 rounded ${
                          RECON_CATEGORY[i.category].cls
                        }`}
                      >
                        {RECON_CATEGORY[i.category].label}
                      </span>
                      {ageBucket(ageDays(i.at))}
                      {shown && details ? `   ${details}` : ''}
                    </span>
                  </button>
                  {actions(i)}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
