// src/components/payments/CardPaymentsPanel.tsx
// Payments → Card payments: every card payment taken through Paystack. Connecting Paystack is in
// Settings → Paystack (src/features/settings/payments/PaystackSetup.tsx).
// Card machine (PDQ) payments aren't here; they are ordinary Card payments and sales.

import { Checkbox } from '../shared/Checkbox';
import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Copy, CreditCard, Loader2, Nfc, Globe, Settings2, XCircle } from 'lucide-react';
import { CardRepository, type CardPayment, type CardStatus, type PaystackPayout } from '../../services/repositories';
import { useAppStore } from '../../stores/appStore';
import { hasRolePermission } from '../../utils/permissions';
import { formatCurrency } from '../../utils/helpers';
import { toUserMessage } from '../../utils/userError';
import { describeCard, forgetCardStatus, loadCardStatus } from './CardChargeSheet';
import { Loader } from '@/src/components/shared/Loader';
import { openSettings } from '../../features/settings/openSettings';
import { isTestSystem } from '@/src/config/system';

const card = 'bg-app-card border border-app-border rounded-2xl p-4 sm:p-5 shadow-sm';
const input = 'w-full bg-app-bg text-app-text border border-app-border rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-amber-500';
const label = 'block text-xs font-semibold text-app-text-muted';

function when(iso?: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const PURPOSE: Record<CardPayment['purpose'], string> = {
  sale: 'Till sale',
  payment: 'Payment',
  online_order: 'Website order',
};

function StatusBadge({ p }: { p: CardPayment }) {
  if (p.status === 'success') return <span className="inline-flex items-center gap-1 text-emerald-600 text-xs font-semibold"><CheckCircle2 size={14} /> Paid</span>;
  if (p.status === 'pending') return <span className="inline-flex items-center gap-1 text-amber-600 text-xs font-semibold"><Clock size={14} /> Waiting</span>;
  if (p.status === 'cancelled') return <span className="inline-flex items-center gap-1 text-app-text-muted text-xs font-semibold"><XCircle size={14} /> Stopped</span>;
  return <span className="inline-flex items-center gap-1 text-red-500 text-xs font-semibold"><XCircle size={14} /> Not paid</span>;
}

export default function CardPaymentsPanel() {
  const { showToast, currentEmployee } = useAppStore();
  const role = currentEmployee?.role || 'Guest';
  const canConfigure = hasRolePermission(role, 'settings.integrations');

  const [status, setStatus] = useState<CardStatus | null | undefined>(undefined);
  const [rows, setRows] = useState<CardPayment[]>([]);
  const [payouts, setPayouts] = useState<PaystackPayout[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const loadStatus = async () => setStatus(await loadCardStatus(true));

  useEffect(() => {
    void loadStatus();
    // Nothing to show on a database without payouts yet.
    CardRepository.payouts().then(setPayouts).catch(() => setPayouts([]));
    return CardRepository.subscribe(setRows);
  }, []);

  const recheck = async (p: CardPayment) => {
    setBusy(p.reference);
    try {
      const next = await CardRepository.check(p.reference);
      showToast(next.status === 'success' ? 'Paid' : 'Checked', next.status === 'success' ? `${p.reference} is paid.` : `Paystack says it isn't paid yet.`, undefined, next.status === 'success' ? 'success' : 'info');
    } catch (err) {
      showToast('Check failed', toUserMessage(err), undefined, 'error');
    } finally {
      setBusy(null);
    }
  };

  // A till sale paid by card but never saved as a sale (the app closed in between, say).
  const unattached = rows.filter((r) => r.purpose === 'sale' && r.status === 'success' && !r.transactionId && !r.paymentId);
  const paidTotal = rows.filter((r) => r.status === 'success').reduce((s, r) => s + (r.amountPaid ?? r.amount), 0);

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      <section className={card}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 flex items-center justify-center shrink-0">
              <CreditCard size={16} className="text-blue-500" />
            </div>
            <div>
              <h3 className="text-sm font-semibold">Card payments and links</h3>
              <p className="text-xs text-app-text-muted">
                {status === undefined
                  ? 'Checking…'
                  : status?.connected
                  ? <>Paid by card or link through Paystack: <b>{formatCurrency(paidTotal)}</b></>
                  : 'Card machine only. Paystack is not connected.'}
              </p>
            </div>
          </div>
          {canConfigure && status !== undefined && (
            <button
              type="button"
              onClick={() => openSettings('paystack')}
              className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Settings2 size={14} /> {status?.connected ? 'Paystack settings' : 'Set up Paystack in Settings'}
            </button>
          )}
        </div>
        {!status?.connected && status !== undefined && !canConfigure && (
          <p className="mt-3 text-sm text-app-text-muted">Ask an owner or admin to connect Paystack.</p>
        )}
      </section>

      {unattached.length > 0 && (
        <section className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4">
          <h3 className="text-sm font-semibold flex items-center gap-1.5">
            <AlertTriangle size={15} className="text-amber-600" /> Paid, but no
            sale was saved
          </h3>
          <p className="text-xs text-app-text-muted mt-1">
            Paid by M-Pesa or Airtel Money: make the sale again with that method
            and this reference as its code. Otherwise it is recorded as a walk-in
            payment by itself, 30 minutes after it was paid.
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {unattached.map((r) => (
              <li key={r.id}>
                {formatCurrency(r.amountPaid ?? r.amount)} {r.paidMethod} {when(r.paidAt)}{' '}
                <span className="font-mono">{r.reference}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={card}>
        <h3 className="text-sm font-semibold mb-3">Recent payments</h3>
        {rows.length === 0 ? (
          <p className="text-sm text-app-text-muted">
            No card payments through Paystack yet.
          </p>
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-app-text-muted">
                  <th className="px-1 py-1.5 font-medium">When</th>
                  <th className="px-1 py-1.5 font-medium">For</th>
                  <th className="px-1 py-1.5 font-medium text-right">Amount</th>
                  <th className="px-1 py-1.5 font-medium">Paid with</th>
                  <th className="px-1 py-1.5 font-medium">Status</th>
                  <th className="px-1 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    className="border-t border-app-border/60 align-top"
                  >
                    <td className="px-1 py-2 whitespace-nowrap text-xs">
                      {when(r.createdAt)}
                    </td>
                    <td className="px-1 py-2">
                      <div>
                        {PURPOSE[r.purpose]}
                        {r.payerName ? `   ${r.payerName}` : ''}
                      </div>
                      <div className="text-[11px] text-app-text-muted font-mono">
                        {r.reference}{' '}
                        {r.channel === 'terminal' ? 'reader' : 'online'}
                      </div>
                    </td>
                    <td className="px-1 py-2 text-right tabular-nums whitespace-nowrap">
                      {formatCurrency(r.amountPaid ?? r.amount)}
                    </td>
                    <td className="px-1 py-2 text-xs whitespace-nowrap">
                      {r.paidMethod === 'Card' ? describeCard(r.cardBrand, r.cardLast4) : r.status === 'success' ? r.paidMethod : ''}
                    </td>
                    <td className="px-1 py-2">
                      <StatusBadge p={r} />
                      {r.status === 'failed' && r.failureReason && (
                        <div className="text-[11px] text-app-text-muted">
                          {r.failureReason}
                        </div>
                      )}
                    </td>
                    <td className="px-1 py-2 text-right">
                      {r.status === 'pending' && (
                        <button
                          type="button"
                          disabled={busy === r.reference}
                          onClick={() => void recheck(r)}
                          className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                        >
                          {busy === r.reference ? 'Checking…' : 'Check'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {payouts.length > 0 && (
        <section className={card}>
          <h3 className="text-sm font-semibold">Paid out by Paystack</h3>
          <p className="text-xs text-app-text-muted mt-0.5 mb-2">
            Moves from the Paystack balance by itself, after Paystack's fees.
          </p>
          <ul className="divide-y divide-app-border/60 text-sm">
            {payouts.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  {new Date(`${o.settledOn}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                  <span className="block text-xs text-app-text-muted">
                    To {o.paidTo}, {o.payments} payment{o.payments === 1 ? '' : 's'}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{formatCurrency(o.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
