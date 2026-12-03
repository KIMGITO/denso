// "Prompt customer's phone" at the till (POS and Quick Sale), BEFORE the sale is saved.
// The network comes from the number; when the customer pays, the payment method and its code
// fill in by themselves and the cashier finishes the sale as usual (money first, 20261217001).
// A paid till prompt records no money by itself: the sale saved with its code claims it
// (20261219002). If the sale is never finished, M-Pesa money waits on the Unclaimed screen and
// Airtel money is recorded as a walk-in payment after 30 minutes, so nothing is lost.
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { CheckCircle2, Loader2, Send, XCircle } from 'lucide-react';
import MobileMoneyPhoneField, { promptTarget } from './MobileMoneyPhoneField';
import ProviderLogo from './ProviderLogo';
import { PromptRepository } from '../../services/repositories';
import { usePromptReadiness } from '../../hooks/usePromptReadiness';
import { formatCurrency } from '../../utils/helpers';
import { toUserMessage } from '../../utils/userError';
import { isNetworkError } from '../../services/offline/salesOutbox';
import { useTransactionStore } from '../../stores/transactionStore';
import { PROVIDER_NAMES } from '../../../supabase/functions/shared/kenyaPhone';
import type { PaymentPrompt, PromptProvider } from '../../types';

const POLL_MS = 3_000;
/** Ask the network directly (not only wait for its callback) after this long, then every so often. */
const CHECK_AFTER_MS = 45_000;
const CHECK_EVERY_MS = 30_000;
/** Stop following after this long; a late payment still lands in the till queue. */
const GIVE_UP_MS = 300_000;
/** The status query's stand-in receipt; the real M-Pesa code comes with the late callback. */
const STAND_IN_RECEIPT = 'QRY-';
const METHOD: Readonly<Record<PromptProvider, 'M-Pesa' | 'Airtel Money'>> = { mpesa: 'M-Pesa', airtel: 'Airtel Money' };

type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'waiting'; readonly provider: PromptProvider; readonly id: string; readonly amount: number; readonly started: number }
  | { readonly kind: 'paid'; readonly provider: PromptProvider; readonly code: string; readonly amount: number }
  | { readonly kind: 'failed'; readonly message: string };

/** What the cashier is told while a prompt is out. Offline is not a failure: the money still lands. */
function waitingText(provider: PromptProvider, amount: number, late: boolean, isOnline: boolean): string {
  if (!isOnline) return `Offline. Not a failure: if the customer pays, the money is kept and shows here when you're back. Or type the code from their ${PROVIDER_NAMES[provider]} SMS.`;
  if (late) return `No code yet. If they paid, type the code from their ${PROVIDER_NAMES[provider]} SMS above.`;
  return `Prompt sent for ${formatCurrency(amount)}. Waiting for the customer to enter their PIN.`;
}

export default function TillPromptPanel({ amount, defaultPhone = '', onPaid, className = '' }: {
  /** The sale total. Prompts take whole shillings. */
  readonly amount: number;
  readonly defaultPhone?: string;
  /** The customer paid: use this method and code for the sale. */
  readonly onPaid: (method: 'M-Pesa' | 'Airtel Money', code: string) => void;
  readonly className?: string;
}): ReactElement | null {
  const readiness = usePromptReadiness();
  const isOnline = useTransactionStore((s) => s.isOnline);
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(defaultPhone);
  const [movedTo, setMovedTo] = useState<PromptProvider | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [late, setLate] = useState(false);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;

  // Follow a sent prompt until the network answers.
  useEffect(() => {
    if (phase.kind !== 'waiting') return;
    let stopped = false;
    let lastCheck = 0;
    const tick = async (): Promise<void> => {
      const elapsed = Date.now() - phase.started;
      try {
        let p: PaymentPrompt | null = await PromptRepository.get(phase.provider, phase.id);
        if (p?.status === 'Pending' && elapsed > CHECK_AFTER_MS && Date.now() - lastCheck > CHECK_EVERY_MS) {
          lastCheck = Date.now();
          await PromptRepository.check(p).catch(() => undefined);
          p = await PromptRepository.get(phase.provider, phase.id);
        }
        if (stopped || !p) return;
        if (p.status === 'Failed') {
          setPhase({ kind: 'failed', message: p.resultMessage || 'The customer did not pay.' });
          return;
        }
        const code = p.receiptNumber ?? '';
        if (p.status === 'Completed' && code && !code.startsWith(STAND_IN_RECEIPT)) {
          setPhase({ kind: 'paid', provider: phase.provider, code, amount: p.amount });
          onPaidRef.current(METHOD[phase.provider], code);
          return;
        }
        // Paid but only the stand-in receipt so far: keep waiting for the real code.
        setLate(p.status === 'Completed' || elapsed > GIVE_UP_MS);
      } catch { /* a weak connection; try again on the next tick */ }
    };
    const timer = setInterval(() => { void tick(); }, POLL_MS);
    void tick();
    return () => { stopped = true; clearInterval(timer); };
  }, [phase]);

  const whole = Number.isInteger(amount);
  if (amount < 1) return null;

  const target = promptTarget(phone, movedTo, readiness);
  const waiting = phase.kind === 'waiting';

  const send = async (): Promise<void> => {
    if (!target || busy || !whole) return;
    setBusy(true);
    setLate(false);
    try {
      const id = await PromptRepository.send(target.provider, {
        phone: target.msisdn, amount, ported: target.ported, forTill: true, description: 'Till sale',
      });
      setPhase({ kind: 'waiting', provider: target.provider, id, amount, started: Date.now() });
    } catch (e) {
      // A dropped connection is not a "no": the prompt may have reached the phone. If the
      // customer pays it, the money waits in the till queue and shows under the code box.
      setPhase({
        kind: 'failed',
        message: isNetworkError(e)
          ? 'The connection dropped, so we can\'t tell if the prompt reached the phone. Ask the customer before sending again. If they paid, the payment shows under the code box: tap it.'
          : toUserMessage(e, 'The prompt could not be sent. Try again.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const stop = (): void => { setPhase({ kind: 'idle' }); setLate(false); };

  if (phase.kind === 'paid') {
    return (
      <div
        className={`flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 ${className}`}
        role="status"
      >
        <ProviderLogo provider={phase.provider} size="sm" />
        <CheckCircle2 size={16} aria-hidden="true" />
        <span>
          <b>{PROVIDER_NAMES[phase.provider]}</b> paid{' '}
          {formatCurrency(phase.amount)} code {phase.code}. Finish the sale.
        </span>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl ring-1 ring-app-border text-xs font-semibold text-app-text hover:bg-app-bg cursor-pointer ${className}`}
      >
        <ProviderLogo provider="mpesa" size="sm" />
        <ProviderLogo provider="airtel" size="sm" />
        Prompt the customer's phone
      </button>
    );
  }

  return (
    <div className={`flex flex-col gap-2 rounded-xl border border-app-border p-3 ${className}`}>
      <MobileMoneyPhoneField
        id="till-prompt-phone"
        phone={phone}
        onPhoneChange={setPhone}
        movedTo={movedTo}
        onMovedToChange={setMovedTo}
        readiness={readiness}
        disabled={waiting}
        autoFocus
      />
      {!whole && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Prompts take whole shillings and this sale has cents. Take the payment manually and type its code.
        </p>
      )}
      {waiting ? (
        <div className="flex flex-col gap-1.5" role="status">
          <p className="flex items-center gap-1.5 text-xs text-app-text-muted">
            <Loader2 size={14} className="animate-spin text-amber-500" aria-hidden="true" />
            {waitingText(phase.provider, phase.amount, late, isOnline)}
          </p>
          {phase.amount !== amount && (
            <p className="text-xs text-amber-700 dark:text-amber-400">The total changed after the prompt was sent. Send a new prompt for {formatCurrency(amount)}.</p>
          )}
          <button type="button" onClick={stop} className="self-start text-xs font-semibold text-app-text-muted hover:text-app-text hover:underline cursor-pointer">
            Stop waiting (another number or pay manually)
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void send()}
          disabled={!target || busy || !whole}
          className={`flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40 ${target?.provider === 'airtel' ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'}`}
        >
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}
          {target ? `Ask ${formatCurrency(amount)} by ${PROVIDER_NAMES[target.provider]}` : `Ask ${formatCurrency(amount)}`}
        </button>
      )}
      {phase.kind === 'failed' && (
        <p className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400" role="alert">
          <XCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" /> {phase.message} Try again, use another number or pay manually.
        </p>
      )}
    </div>
  );
}
