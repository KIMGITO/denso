// src/components/checkout/CheckoutPanel.tsx
// The one checkout for paying the platform: new company, add-ons and upgrades, renewals and
// maintenance. Shows what the server priced (lines), the ways to pay (the Console can switch each off) as cards with their logos,
// the processing fee for the chosen way, and one large Pay button. While paying it shows the
// waiting state (M-Pesa prompt on the phone, or Paystack's page) with the time left in the
// server's window, then paid or not paid. While waiting, "I have paid" (green) and "Cancel" (red)
// sit side by side; a cancel, on this screen or on the phone, goes back to the ways to pay.
// "Problem with a payment?" is always there; there is no box for typing a payment code.

import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { CheckCircle2, Clock, ExternalLink, Info, Lock, Smartphone, X, XCircle } from 'lucide-react';
import { Field, TextInput } from '../shared/Input';
import { Checkbox } from '../shared/Checkbox';
import { Loader } from '../shared/Loader';
import { formatMoney } from '../../utils/money';
import { coversText } from '../../utils/subscription';
import { getSupabase } from '../../services/supabaseClient';
import { useAuthStore } from '../../stores/authStore';
import { ApplePayMark, GooglePayMark, MastercardMark, MpesaMark, VisaMark } from './PaymentLogos';
import PaymentProblemSheet from './PaymentProblemSheet';
import { usePlatformCheckout, type ChargeView, type PayChoice } from './usePlatformCheckout';

interface Method {
  id: PayChoice;
  title: string;
  hint: string;
  logos: ReactNode;
}

const METHODS: ReadonlyArray<Method> = [
  { id: 'mpesa', title: 'M-Pesa', hint: 'A prompt comes to your phone. Enter your PIN.', logos: <MpesaMark /> },
  { id: 'card', title: 'Card', hint: 'Visa or Mastercard, on Paystack\'s secure page.', logos: <><VisaMark /><MastercardMark /></> },
  { id: 'wallet', title: 'Google Pay or Apple Pay', hint: 'Use a card saved on your phone or browser.', logos: <><GooglePayMark /><ApplePayMark /></> },
];

// A Safaricom-style number: 07xx, 01xx, 2547xx or +2547xx and 8 more digits. The server checks again.
// Matches "0712345678" and "+254712345678"; rejects "0812345678" and "712345".
// https://regex101.com/?regex=%5E(%3F%3A%5C%2B%3F254%7C0)(%3F%3A7%7C1)%5Cd%7B8%7D%24&testString=0712345678
const MPESA_NUMBER = /^(?:\+?254|0)(?:7|1)\d{8}$/;
// Spaces and dashes people type inside a phone number. Matches " " in "0712 345 678"; leaves "0712345678" as it is.
// https://regex101.com/?regex=%5B%5Cs-%5D&flags=g&testString=0712%20345-678
const PHONE_GAPS = /[\s-]/g;

/** What the summary lists: the server's lines, or just the amount due. */
function summaryLines(charge: ChargeView | null): ChargeView['lines'] {
  if (!charge) return [];
  return charge.lines?.length ? charge.lines : [{ label: 'Amount due', amount: charge.remaining }];
}

function totalText(charge: ChargeView | null, quote: { total: number } | null): string {
  if (quote) return formatMoney(quote.total);
  return charge ? formatMoney(charge.remaining) : '…';
}

function payLabel(pricing: boolean, quote: { total: number } | null): string {
  if (pricing) return 'Updating the price…';
  return quote ? `Pay ${formatMoney(quote.total)}` : 'Pay';
}

function MethodCards({ methods, value, onChange, disabled }: { methods: ReadonlyArray<Method>; value: PayChoice; onChange: (v: PayChoice) => void; disabled: boolean }): ReactElement {
  return (
    <div role="radiogroup" aria-label="How to pay" className="grid grid-cols-1 sm:grid-flow-col sm:auto-cols-fr gap-2.5">
      {methods.map((m) => {
        const on = m.id === value;
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(m.id)}
            className={`relative flex sm:flex-col items-center sm:items-start gap-3 sm:gap-2.5 rounded-2xl p-3.5 text-left transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              on ? 'ring-2 ring-amber-500 bg-amber-500/5 shadow-sm' : 'ring-1 ring-app-border bg-app-card hover:ring-amber-500/50'
            }`}
          >
            <span className="flex items-center gap-1.5 shrink-0 sm:order-none order-last">{m.logos}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-app-text">{m.title}</span>
              <span className="block text-[11px] leading-snug text-app-text-muted mt-0.5">{m.hint}</span>
            </span>
            <span
              aria-hidden
              className={`absolute top-2.5 right-2.5 size-4 rounded-full border-2 grid place-items-center ${on ? 'border-amber-500 bg-amber-500' : 'border-app-border'}`}
            >
              {on ? <span className="size-1.5 rounded-full bg-white" /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export interface CheckoutPanelProps {
  /** The charge to pay; null while the server prices it the first time. */
  charge: ChargeView | null;
  /** The server is re-pricing after a change (add-ons): the Pay button waits. */
  pricing?: boolean;
  /** A pricing error from the server (shown instead of the Pay button). */
  pricingError?: string | null;
  /** Called once the money has arrived. */
  onPaid: () => void;
  /** Tells the parent a payment is on the way, so it can lock the add-ons. */
  onWaitingChange?: (waiting: boolean) => void;
  /** Text under "Payment received". */
  paidText?: string;
  /** Plan payments: offer "Renew automatically with this card" (ticked by default) when paying by card. */
  offerSaveCard?: boolean;
}

export default function CheckoutPanel({ charge, pricing = false, pricingError, onPaid, onWaitingChange, paidText, offerSaveCard = false }: CheckoutPanelProps) {
  const accountPhone = useAuthStore((s) => s.currentUser?.phone ?? '');
  const [choice, setChoice] = useState<PayChoice>('mpesa');
  const [phone, setPhone] = useState(accountPhone);
  const [problemOpen, setProblemOpen] = useState(false);
  const [saveCard, setSaveCard] = useState(true);
  const { run, start, resume, cancel, checkNow } = usePlatformCheckout(onPaid);
  // Ways to pay switched off in the Console are hidden (20261231039); the server refuses them too.
  const [methods, setMethods] = useState<ReadonlyArray<Method>>(METHODS);
  useEffect(() => {
    let stale = false;
    void getSupabase().rpc('platform_pay_ways').then(({ data }) => {
      const on = data ? METHODS.filter((m) => (data as Record<string, boolean>)[m.id] !== false) : METHODS;
      if (stale || on.length === 0) return;
      setMethods(on);
      setChoice((c) => (on.some((m) => m.id === c) ? c : on[0].id));
    });
    return () => { stale = true; };
  }, []);
  const waiting = run.phase === 'starting' || run.phase === 'waiting' || run.phase === 'overdue';

  // A payment started earlier (screen closed, app reloaded) carries on.
  const pendingRef = charge?.pending?.reference;
  useEffect(() => {
    if (charge?.pending && run.phase === 'idle') resume(charge.pending);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRef]);
  useEffect(() => {
    onWaitingChange?.(waiting);
  }, [waiting, onWaitingChange]);

  const quote = charge?.quotes?.[choice === 'mpesa' ? 'mpesa' : 'card'] ?? null;
  const phoneOk = choice !== 'mpesa' || MPESA_NUMBER.test(phone.replace(PHONE_GAPS, ''));
  const canPay = !!charge && !!quote && !pricing && !pricingError && phoneOk && !waiting;

  const pay = () => {
    if (charge && canPay) void start(charge.id, choice, phone.trim(), offerSaveCard && saveCard);
  };
  const [cancelling, setCancelling] = useState(false);
  /** Cancel: ask Paystack first (money that arrived still counts), then back to the ways to pay. */
  const stop = async () => {
    setCancelling(true);
    await cancel();
    setCancelling(false);
  };

  // ── Paid
  if (run.phase === 'paid' || charge?.status === 'approved' || charge?.status === 'paid') {
    return (
      <div className="rounded-2xl ring-1 ring-emerald-500/40 bg-emerald-500/5 p-5 flex flex-col items-center text-center gap-2">
        <CheckCircle2 size={40} className="text-emerald-500" aria-hidden />
        <p className="text-base font-semibold text-app-text">Payment received</p>
        <p className="text-xs text-app-text-muted max-w-sm">{paidText ?? 'Thank you. A receipt is on its way to your email.'}</p>
      </div>
    );
  }

  const lines = summaryLines(charge);

  return (
    <div className="flex flex-col gap-4 text-app-text">
      {/* What is being paid for, as the server priced it */}
      <section className="rounded-2xl ring-1 ring-app-border bg-app-card p-4 flex flex-col gap-1.5" aria-busy={pricing || !charge}>
        <h4 className="text-xs font-bold mb-1">Order summary</h4>
        {!charge && !pricingError ? <Loader size="inline" label="Working out the price…" /> : null}
        {coversText(charge?.covers_from, charge?.covers_to) ? (
          <div className="flex items-baseline justify-between gap-3 text-xs pb-1.5 mb-1 border-b border-app-border">
            <span className="text-app-text-muted">Covers</span>
            <span className="text-right font-semibold tabular-nums">{coversText(charge?.covers_from, charge?.covers_to)}</span>
          </div>
        ) : null}
        {lines.map((l) => (
          <div key={l.label} className="flex items-baseline justify-between gap-3 text-xs">
            <span className="min-w-0">{l.label}</span>
            <span className="shrink-0 tabular-nums">{formatMoney(l.amount)}</span>
          </div>
        ))}
        {charge && charge.paid > 0 ? (
          <div className="flex items-baseline justify-between gap-3 text-xs text-app-text-muted">
            <span>Already paid</span>
            <span className="tabular-nums">-{formatMoney(charge.paid)}</span>
          </div>
        ) : null}
        {quote ? (
          <div className="flex items-baseline justify-between gap-3 text-xs text-app-text-muted">
            <span>Processing fee ({choice === 'mpesa' ? 'M-Pesa' : 'card'})</span>
            <span className="tabular-nums">{formatMoney(quote.fee)}</span>
          </div>
        ) : null}
        <div className="border-t border-app-border my-1" />
        <div className={`flex items-baseline justify-between gap-3 transition-opacity ${pricing ? 'opacity-50' : ''}`}>
          <span className="text-sm font-bold">Total</span>
          <span className="text-lg font-bold tabular-nums">{totalText(charge, quote)}</span>
        </div>
        {pricingError ? <p className="text-xs font-semibold text-red-600">{pricingError}</p> : null}
      </section>

      {waiting ? (
        <WaitingCard
          choice={run.choice ?? choice}
          phone={phone}
          amount={run.amount}
          url={run.url}
          starting={run.phase === 'starting'}
          overdue={run.phase === 'overdue'}
          expiresAt={run.expiresAt}
          message={run.message}
          checking={run.checking}
          cancelling={cancelling}
          onCheck={checkNow}
          onCancel={stop}
        />
      ) : (
        <>
          <section className="flex flex-col gap-2.5">
            <h4 className="text-xs font-bold">Pay with</h4>
            <MethodCards methods={methods} value={choice} onChange={setChoice} disabled={waiting} />
          </section>

          {choice === 'mpesa' ? (
            <Field label="M-Pesa number" error={phone && !phoneOk ? 'Enter a Safaricom number like 0712 345 678.' : undefined}>
              <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" inputMode="tel" autoComplete="tel" />
            </Field>
          ) : null}

          {offerSaveCard && choice === 'card' ? (
            <Checkbox
              checked={saveCard}
              onChange={setSaveCard}
              label="Renew automatically with this card"
              description="We charge this card for the next period on your paid-up date, after an email reminder. Turn it off any time on Plan."
            />
          ) : null}

          {run.phase === 'idle' && run.message ? (
            <p role="status" className="flex items-start gap-2 rounded-xl bg-app-bg ring-1 ring-app-border px-3 py-2.5 text-xs font-medium text-app-text-muted">
              <Info size={14} className="shrink-0 mt-px" aria-hidden /> {run.message}
            </p>
          ) : null}
          {run.phase === 'failed' && run.message ? (
            <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2.5 text-xs font-medium text-red-700 dark:text-red-400">
              <XCircle size={14} className="shrink-0 mt-px" aria-hidden /> {run.message}
            </p>
          ) : null}

          <button
            type="button"
            disabled={!canPay}
            onClick={pay}
            className="w-full h-13 min-h-12 rounded-2xl bg-amber-500 hover:bg-amber-600 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-[15px] font-bold inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
          >
            <Lock size={15} aria-hidden />
            {payLabel(pricing, quote)}
          </button>
          <p className="text-center text-[11px] text-app-text-muted">
            Secured by Paystack. The amount is set by us and can't be changed on the way.
          </p>
        </>
      )}

      <button
        type="button"
        onClick={() => setProblemOpen(true)}
        className="self-center text-xs font-semibold text-app-text-muted underline underline-offset-2 hover:text-app-text cursor-pointer"
      >
        Problem with a payment?
      </button>
      {problemOpen ? <PaymentProblemSheet reference={run.reference ?? charge?.pending?.reference ?? null} onClose={() => setProblemOpen(false)} /> : null}
    </div>
  );
}

function Amount({ value }: { value: number | null }): ReactElement {
  return value != null ? <b className="text-app-text">{formatMoney(value)}</b> : <>the amount</>;
}

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const TWO_DIGITS = 2;

/** "14:05" from milliseconds. */
function mmss(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / MS_PER_SECOND));
  const minutes = Math.floor(total / SECONDS_PER_MINUTE);
  const seconds = total % SECONDS_PER_MINUTE;
  return `${minutes}:${String(seconds).padStart(TWO_DIGITS, '0')}`;
}

/** Time left until the server stops waiting; only shown, never decides anything. */
function TimeLeft({ expiresAt }: { expiresAt: string | null }): ReactElement | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), MS_PER_SECOND);
    return () => clearInterval(tick);
  }, []);
  if (!expiresAt) return null;
  const left = new Date(expiresAt).getTime() - now;
  return (
    <p className="inline-flex items-center gap-1 text-[11px] text-app-text-muted tabular-nums">
      <Clock size={11} aria-hidden /> {left > 0 ? `Open for ${mmss(left)} more` : 'Checking with Paystack…'}
    </p>
  );
}

/** "I have paid" in green and "Cancel" in red, side by side. */
function PaidOrCancel({ checking, cancelling, onCheck, onCancel }: {
  checking: boolean;
  cancelling: boolean;
  onCheck: () => void;
  onCancel: () => void;
}): ReactElement {
  const busy = checking || cancelling;
  return (
    <div className="grid grid-cols-2 gap-2 w-full max-w-sm">
      <button
        type="button"
        disabled={busy}
        onClick={onCheck}
        className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <CheckCircle2 size={15} aria-hidden /> {checking ? 'Checking…' : 'I have paid'}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onCancel}
        className="h-11 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <X size={15} aria-hidden /> {cancelling ? 'Cancelling…' : 'Cancel'}
      </button>
    </div>
  );
}

function WaitingCard({ choice, phone, amount, url, starting, overdue, expiresAt, message, checking, cancelling, onCheck, onCancel }: {
  choice: PayChoice;
  phone: string;
  amount: number | null;
  url: string | null;
  starting: boolean;
  overdue: boolean;
  expiresAt: string | null;
  message: string | null;
  checking: boolean;
  cancelling: boolean;
  onCheck: () => void;
  onCancel: () => void;
}): ReactElement {
  const mpesa = choice === 'mpesa';
  if (overdue) {
    return (
      <section aria-live="polite" className="rounded-2xl ring-1 ring-app-border bg-app-card p-5 flex flex-col items-center text-center gap-3">
        <Clock size={28} className="text-amber-600" aria-hidden />
        <p className="text-sm font-semibold">Time for this payment is up</p>
        <p className="text-xs text-app-text-muted max-w-xs">{message}</p>
        <PaidOrCancel checking={checking} cancelling={cancelling} onCheck={onCheck} onCancel={onCancel} />
      </section>
    );
  }
  return (
    <section aria-live="polite" className="rounded-2xl ring-2 ring-amber-500/60 bg-amber-500/5 p-5 flex flex-col items-center text-center gap-3">
      <span className="relative grid place-items-center size-14 rounded-full bg-amber-500/15 text-amber-600">
        <span className="absolute inset-0 rounded-full bg-amber-500/20 animate-ping" aria-hidden />
        {mpesa ? <Smartphone size={26} aria-hidden /> : <Lock size={24} aria-hidden />}
      </span>
      {starting ? <p className="text-sm font-semibold">{mpesa ? 'Sending the prompt…' : 'Opening Paystack…'}</p> : null}
      {!starting && mpesa ? (
        <>
          <p className="text-sm font-semibold">Check your phone</p>
          <p className="text-xs text-app-text-muted max-w-xs">
            Enter your M-Pesa PIN on {phone || 'your phone'} to pay <Amount value={amount} />. This screen moves on by itself the moment the money arrives.
          </p>
        </>
      ) : null}
      {!starting && !mpesa ? (
        <>
          <p className="text-sm font-semibold">Finish on Paystack's page</p>
          <p className="text-xs text-app-text-muted max-w-xs">
            Pay <Amount value={amount} /> on the page that opened. This screen moves on by itself the moment the money arrives.
          </p>
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 underline">
              <ExternalLink size={12} aria-hidden /> Open the page again
            </a>
          ) : null}
        </>
      ) : null}
      {!starting && message ? <p className="text-[11px] text-app-text-muted max-w-xs">{message}</p> : null}
      <Loader size="inline" />
      {!starting ? <TimeLeft expiresAt={expiresAt} /> : null}
      {!starting ? (
        <>
          <PaidOrCancel checking={checking} cancelling={cancelling} onCheck={onCheck} onCancel={onCancel} />
          <p className="text-[11px] text-app-text-muted max-w-xs">
            {mpesa ? 'No prompt, or want to pay another way? Tap Cancel.' : 'Want to pay another way? Tap Cancel.'}
          </p>
        </>
      ) : null}
    </section>
  );
}
