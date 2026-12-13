import { useEffect, useState, type ReactElement } from 'react';
import { ReceiptText } from 'lucide-react';
import TextInput from '../shared/Input';
import { getSupabase } from '../../services/supabaseClient';
import { useBusinessStore } from '../../stores/businessStore';
import { formatCurrency } from '../../utils/helpers';
import { roundMoney } from '../../utils/money';
import { paymentCodeLabel, paymentCodeProblem, tidyPaymentCode } from '../../utils/paymentProof';
import type { PaymentMethod } from '../../types';

/** A till payment that arrived and is not given to a sale yet (mpesa_till_payments). */
export interface WaitingPayment {
  readonly code: string;
  /** What is still free to give (amount less what other sales already took). */
  readonly left: number;
  readonly amount: number;
  /** Name from Safaricom, else the phone, else the account typed by the payer. Never made up. */
  readonly payer: string;
  readonly phone: string;
  readonly billRef: string;
  readonly at: string;
}

const RECENT_HOURS = 6;
const MAX_SUGGESTIONS = 4;
const HOUR_MS = 3_600_000;
const FETCH_LIMIT = 50;
/** Half a cent: money is stored to the cent, so anything closer is the same amount. */
const CENT_SLACK = 0.004;

/** Who paid, from what the provider sent: name, else phone, else the account typed. */
export function payerLabel(r: { payer_name?: string | null; msisdn?: string | null; bill_ref?: string | null }): string {
  return String(r.payer_name || '').trim() || String(r.msisdn || '').trim() || String(r.bill_ref || '').trim() || 'M-Pesa payer';
}

/** "Jane Wanjiku : KSh 500.00 — QWE1234567", the way a till payment is shown everywhere. */
export function waitingPaymentLine(p: Pick<WaitingPayment, 'payer' | 'left' | 'code'>): string {
  return `${p.payer} : ${formatCurrency(p.left)} — ${p.code}`;
}

/** Everything known about a till payment, for the tooltip and the tap-to-view line. */
export function waitingPaymentDetails(p: WaitingPayment): string {
  const when = new Date(p.at).toLocaleString('en-KE', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  return [
    `M-Pesa code ${p.code}`,
    `Received ${when}`,
    `Amount ${formatCurrency(p.amount)}${
      p.left < p.amount ? ` (${formatCurrency(p.left)} still free)` : ''
    }`,
    p.phone && p.phone !== p.payer ? `Phone ${p.phone}` : '',
    p.billRef ? `Account typed ${p.billRef}` : '',
  ]
    .filter(Boolean)
    .join('   ');
}

/**
 * The payment's code, asked for before an M-Pesa, Airtel or bank sale is recorded (money first).
 * For M-Pesa it also lists till payments that arrived in the last hours and cover the sale, so
 * the cashier can tap the one that matches instead of typing. Used by POS.
 * Tapping one shows its full details (the touch-screen version of the hover tooltip) and how
 * much of it this sale uses; the rest stays waiting for another sale.
 */
export default function PaymentCodeField({ method, amount, value, onChange, showError = false, autoFocus = false, id, onUse }: {
  readonly method: PaymentMethod;
  readonly amount: number;
  readonly value: string;
  readonly onChange: (code: string) => void;
  /** Show what is wrong with the code (after the cashier tried to finish). */
  readonly showError?: boolean;
  readonly autoFocus?: boolean;
  readonly id?: string;
  /** The cashier confirms a picked payment is this customer's: the sale locks to it. */
  readonly onUse?: (code: string) => void;
}): ReactElement {
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const [waiting, setWaiting] = useState<readonly WaitingPayment[]>([]);
  const [smaller, setSmaller] = useState(0);
  const label = paymentCodeLabel(method);
  const problem = paymentCodeProblem(method, value);

  // Payments already at the till that could pay this sale. Staff without access to the
  // payments queue simply see none and type the code.
  useEffect(() => {
    if (method !== 'M-Pesa' || !businessId || amount <= 0) {
      setWaiting([]);
      setSmaller(0);
      return;
    }
    let stale = false;
    const since = new Date(Date.now() - RECENT_HOURS * HOUR_MS).toISOString();
    void (async (): Promise<void> => {
      const { data, error } = await getSupabase()
        .from('mpesa_till_payments')
        .select('trans_id, amount, allocated, payer_name, msisdn, bill_ref, trans_time')
        .eq('business_id', businessId)
        .in('status', ['unclaimed', 'partial'])
        .gte('trans_time', since)
        .order('trans_time', { ascending: false })
        .limit(FETCH_LIMIT);
      if (stale || error || !data) return;
      const all = data.map((r) => ({
        code: String(r.trans_id),
        left: roundMoney(Number(r.amount) - Number(r.allocated || 0)),
        amount: roundMoney(Number(r.amount)),
        payer: payerLabel(r),
        phone: String(r.msisdn || ''),
        billRef: String(r.bill_ref || ''),
        at: String(r.trans_time),
      }));
      // One code pays one sale and must cover it; smaller ones are assigned on the Unclaimed screen.
      const covering = all.filter((p) => p.left + CENT_SLACK >= amount);
      setSmaller(all.length - covering.length);
      setWaiting(
        covering
          .sort((a, b) => Math.abs(a.left - amount) - Math.abs(b.left - amount))
          .slice(0, MAX_SUGGESTIONS),
      );
    })();
    return () => {
      stale = true;
    };
  }, [method, businessId, amount]);

  const chosen = tidyPaymentCode(value);
  const picked = waiting.find((p) => p.code.toUpperCase() === chosen);
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-[11px] font-semibold text-app-text-muted"
      >
        {label}{' '}
        <span className="font-normal"> required before the sale is saved</span>
      </label>
      <TextInput
        id={id}
        icon={<ReceiptText />}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={
          method === 'Bank'
            ? 'Reference on the bank slip or SMS'
            : 'From the payment SMS, e.g. QK12AB34CD'
        }
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        autoFocus={autoFocus}
        invalid={showError && !!problem}
        inputClassName="uppercase tracking-wide"
      />
      {waiting.length > 0 && (
        <div
          role="group"
          aria-label="M-Pesa payments waiting at the till"
          className="flex flex-col gap-1"
        >
          <span className="text-[11px] text-app-text-muted">
            Paid to the till, not given to a sale yet. Tap the customer's:
          </span>
          {waiting.map((p) => {
            const on = chosen === p.code.toUpperCase();
            return (
              <button
                key={p.code}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? '' : p.code)}
                title={waitingPaymentDetails(p)}
                className={`flex items-center gap-1.5 min-h-9 px-2.5 rounded-lg text-xs text-left ring-1 transition cursor-pointer ${
                  on
                    ? 'bg-emerald-500/15 ring-emerald-500/50 text-app-text'
                    : 'ring-app-border text-app-text-muted hover:text-app-text hover:bg-app-bg'
                }`}
              >
                <span className="min-w-0 truncate font-medium text-app-text">
                  {p.payer}
                </span>
                <span className="shrink-0">:</span>
                <span className="shrink-0 tabular-nums font-semibold text-app-text">
                  {formatCurrency(p.left)}
                </span>
                <span className="shrink-0">—</span>
                <span className="shrink-0 font-mono tracking-wide">
                  {p.code}
                </span>
              </button>
            );
          })}
          {picked && (
            <p role="status" className="text-[11px] text-app-text-muted">
              {waitingPaymentDetails(picked)}.{' '}
              <span className="text-app-text">
                This sale uses {formatCurrency(Math.min(amount, picked.left))}
                {picked.left - amount > CENT_SLACK
                  ? `; ${formatCurrency(
                      picked.left - amount,
                    )} stays waiting for another sale.`
                  : '.'}
              </span>
              {onUse && (
                <button type="button" onClick={() => onUse(picked.code)}
                  className="ml-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                  Use this payment
                </button>
              )}
            </p>
          )}
        </div>
      )}
      {smaller > 0 && (
        <p className="text-[11px] text-app-text-muted">
          {smaller} smaller payment{smaller === 1 ? '' : 's'} can't pay this alone.
        </p>
      )}
      {showError && problem && (
        <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">
          {problem}
        </p>
      )}
    </div>
  );
}
