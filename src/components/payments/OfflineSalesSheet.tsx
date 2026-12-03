// Sales kept on this device until the server has them (services/offline/salesOutbox).
// Each one says where it stands: waiting for the connection, or refused by the server with the
// reason. A refused sale can have its payment code corrected (typed wrong while offline) or be
// dropped with a reason, which the server keeps. Nothing here moves money: a queued sale only
// counts once the server saves it.
import { useEffect, useState, type ReactElement } from 'react';
import { CloudOff, AlertTriangle, RefreshCw, Trash2, Check } from 'lucide-react';
import { FormSheet, primaryBtn, secondaryBtn } from '../shared/FormSheet';
import { TextInput } from '../shared/Input';
import { salesOutbox, needsAttention, isNetworkError, type QueuedSale } from '../../services/offline/salesOutbox';
import { useTransactionStore } from '../../stores/transactionStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { formatCurrency } from '../../utils/helpers';
import { toUserMessage } from '../../utils/userError';
import { needsPaymentCode, paymentCodeLabel } from '../../utils/paymentProof';

const when = (iso: string): string =>
  new Date(iso).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Where a queued sale stands, in words. */
function stateWord(q: QueuedSale): string {
  if (needsAttention(q)) return 'Refused by the server';
  return q.attempts > 0 ? 'Waiting for the connection' : 'Not sent yet';
}

export default function OfflineSalesSheet({ onClose }: { readonly onClose: () => void }): ReactElement {
  const [queue, setQueue] = useState<QueuedSale[]>(() => salesOutbox.list());
  const [editing, setEditing] = useState<{ ref: string; mode: 'code' | 'drop'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isOnline = useTransactionStore((s) => s.isOnline);
  const syncOfflineSales = useTransactionStore((s) => s.syncOfflineSales);
  const showToast = useNotificationStore((s) => s.showToast);

  useEffect(() => salesOutbox.subscribe((q) => setQueue([...q])), []);

  const retry = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await syncOfflineSales();
    } catch (e) {
      setError(toUserMessage(e, 'Could not sync. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const save = async (): Promise<void> => {
    if (!editing || busy) return;
    setError(null);
    if (editing.mode === 'code') {
      if (!salesOutbox.fixPaymentCode(editing.ref, editing.text)) return setError('It is syncing right now. Try again in a moment.');
      setEditing(null);
      if (isOnline) await retry();
      return;
    }
    if (!editing.text.trim()) return setError('Say why this sale is dropped.');
    setBusy(true);
    try {
      await salesOutbox.discard(editing.ref, editing.text.trim());
      showToast('Sale dropped', 'It never counted: no money, books or stock moved. The reason is kept.', undefined, 'info');
      setEditing(null);
    } catch (e) {
      setError(isNetworkError(e) ? 'Dropping a sale needs the connection, so the reason is kept on the server.' : toUserMessage(e, 'Could not drop the sale.'));
    } finally {
      setBusy(false);
    }
  };

  const refused = queue.filter(needsAttention).length;
  return (
    <FormSheet
      title="Sales on this device"
      subtitle={queue.length === 0 ? 'Everything is on the server.' : `${queue.length} not on the server yet${refused ? ` · ${refused} refused` : ''}`}
      onClose={onClose}
      footer={
        <>
          <button className={secondaryBtn} onClick={onClose}>Close</button>
          <button className={primaryBtn} disabled={busy || !isOnline || queue.length === 0} onClick={() => void retry()}>
            <RefreshCw size={15} className={busy ? 'animate-spin' : ''} /> {isOnline ? 'Sync now' : 'Offline'}
          </button>
        </>
      }
    >
      <p className="text-[11px] text-app-text-muted">
        A sale here counts once the server saves it. Sending one again never records it twice.
      </p>
      {queue.length === 0 && <p className="text-sm text-app-text-muted py-2">Nothing waiting.</p>}
      <ul className="divide-y divide-app-border/60 rounded-xl ring-1 ring-app-border">
        {queue.map((q) => {
          const bad = needsAttention(q);
          const open = editing?.ref === q.tx.referenceId ? editing : null;
          const codeFix = bad && needsPaymentCode(q.tx.paymentMethod);
          return (
            <li key={q.tx.referenceId} className="px-3 py-2 space-y-1.5">
              <div className="flex items-start gap-2">
                {bad
                  ? <AlertTriangle size={15} className="mt-0.5 shrink-0 text-red-600" aria-hidden="true" />
                  : <CloudOff size={15} className="mt-0.5 shrink-0 text-app-text-muted" aria-hidden="true" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <b className="tabular-nums">{formatCurrency(q.tx.finalTotal)}</b> · {q.tx.paymentMethod.replace('_', ' ')}
                    {q.tx.paymentRef ? <span className="font-mono text-xs"> · {q.tx.paymentRef}</span> : null}
                  </p>
                  <p className="text-[11px] text-app-text-muted">
                    {when(q.tx.timestamp)} · {q.tx.customerName || 'Walk-in'} · {stateWord(q)}
                    {q.attempts > 0 ? ` · tried ${q.attempts}×` : ''}
                  </p>
                  {bad && q.lastError && <p className="text-xs text-red-600 dark:text-red-400">{q.lastError}</p>}
                </div>
              </div>
              {bad && !open && (
                <div className="flex flex-wrap gap-2 pl-6">
                  {codeFix && (
                    <button type="button" className="text-xs font-semibold underline cursor-pointer"
                      onClick={() => { setError(null); setEditing({ ref: q.tx.referenceId!, mode: 'code', text: q.tx.paymentRef || '' }); }}>
                      Fix the {paymentCodeLabel(q.tx.paymentMethod).toLowerCase()}
                    </button>
                  )}
                  <button type="button" className="text-xs font-semibold text-red-600 underline cursor-pointer inline-flex items-center gap-1"
                    onClick={() => { setError(null); setEditing({ ref: q.tx.referenceId!, mode: 'drop', text: '' }); }}>
                    <Trash2 size={12} aria-hidden="true" /> Drop this sale
                  </button>
                </div>
              )}
              {open && (
                <div className="pl-6 flex flex-col sm:flex-row gap-2">
                  <TextInput
                    autoFocus
                    value={open.text}
                    onChange={(e) => setEditing({ ...open, text: e.target.value })}
                    placeholder={open.mode === 'code' ? 'Code from the payment message' : 'Why, e.g. customer took the goods back'}
                    inputClassName={open.mode === 'code' ? 'uppercase tracking-wide' : ''}
                    className="flex-1"
                  />
                  <div className="flex gap-2">
                    <button type="button" className={secondaryBtn} onClick={() => setEditing(null)}>Cancel</button>
                    <button type="button" className={primaryBtn} disabled={busy} onClick={() => void save()}>
                      <Check size={15} /> {open.mode === 'code' ? 'Save and send' : 'Drop'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </FormSheet>
  );
}
