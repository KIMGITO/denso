// "Prompt customer's phone" at the till, BEFORE the sale is saved.
// The network comes from the number; when the customer pays, the payment method and its code
// fill in by themselves and the cashier finishes the sale as usual (money first, 20261217001).
// A paid till prompt records no money by itself: the sale saved with its code claims it
// (20261219002). If the sale is never finished, M-Pesa money waits on the Unclaimed screen and
// Airtel money is recorded as a walk-in payment after 30 minutes, so nothing is lost.
// The chosen customer's number fills the phone box (also when they're picked after the panel
// opened). Once a prompt is out, a number that belongs to a customer offers "Link sale to ...":
// that only chooses the sale's customer, and the sale is saved the normal way.
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { CheckCircle2, Link2, Send, XCircle } from 'lucide-react';
import MobileMoneyPhoneField, { promptTarget } from './MobileMoneyPhoneField';
import { customersByPhone, promptPhoneAfterCustomerChange } from './promptCustomer';
import ProviderLogo from './ProviderLogo';
import { PayWithLink } from './PayLinkQr';
import { PromptRepository, type CardPayment } from '../../services/repositories';
import { usePromptReadiness } from '../../hooks/usePromptReadiness';
import { formatCurrency } from '../../utils/helpers';
import { AppError, toUserMessage } from '../../utils/userError';
import { isNetworkError } from '../../services/offline/salesOutbox';
import { useTransactionStore } from '../../stores/transactionStore';
import { normalizeKenyanPhone, PROVIDER_NAMES } from '../../../supabase/functions/shared/kenyaPhone';
import { canStopWaiting } from '../../utils/payLock';
import type { Customer, PaymentPrompt, PromptProvider } from '../../types';
import { Loader } from '@/src/components/shared/Loader';

const POLL_MS = 3_000;
/** Ask the network directly (not only wait for its callback) after this long, then every so often. */
const CHECK_AFTER_MS = 25_000;
const CHECK_EVERY_MS = 15_000;
/** Stop following after this long; a late payment still lands in the till queue. */
const GIVE_UP_MS = 300_000;
/** A prompt through Paystack ends after this long, so a payment link may replace it. */
const PAYSTACK_PROMPT_MS = 185_000;
/** The status query's stand-in receipt; the real M-Pesa code comes with the late callback. */
const STAND_IN_RECEIPT = 'QRY-';
/** Server codes for "the prompt was not sent". */
const REFUSED: readonly string[] = ['STK_REJECTED', 'PUSH_REJECTED'];
const METHOD: Readonly<Record<PromptProvider, 'M-Pesa' | 'Airtel Money'>> = { mpesa: 'M-Pesa', airtel: 'Airtel Money' };

type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'waiting'; readonly provider: PromptProvider; readonly id: string; readonly amount: number; readonly started: number; readonly viaPaystack: boolean; readonly uncertain?: boolean }
  | { readonly kind: 'paid'; readonly provider: PromptProvider; readonly code: string; readonly amount: number }
  /** `link`: it went through Paystack, so a payment link can be sent instead. */
  | { readonly kind: 'failed'; readonly message: string; readonly link?: { readonly provider: PromptProvider; readonly promptId?: string } };

/** What the cashier is told while a prompt is out. Offline is not a failure: the money still lands. */
function waitingText(provider: PromptProvider, amount: number, late: boolean, isOnline: boolean, viaPaystack: boolean): string {
  // A prompt through Paystack has Paystack's own code: the SMS code would count the money twice.
  if (viaPaystack && !isOnline) return 'Offline. Wait, or stop and take the money another way.';
  if (!isOnline) return 'Offline. Payment shows here later, or type code.';
  if (late && viaPaystack) return 'No answer yet. If paid, hold the sale.';
  if (late) return 'No code yet. If paid, type SMS code.';
  return `Prompt sent for ${formatCurrency(amount)}. Waiting for their PIN.`;
}

const firstName = (c: Customer): string => (c.firstName || c.name).split(' ')[0] || c.name;

export default function TillPromptPanel({
  amount, defaultPhone = '', onPaid, className = '', customers, linkedCustomerId = null, onLinkCustomer,
  onStart, onSent, onEnded, resume = null,
}: {
  /** Called before a prompt is sent; false stops it (the till locks the sale here). */
  readonly onStart?: () => Promise<boolean>;
  /** The prompt is out. */
  readonly onSent?: (provider: PromptProvider, promptId: string, viaPaystack: boolean) => void;
  /** The prompt failed, or the cashier stopped waiting after it went unanswered. */
  readonly onEnded?: () => void;
  /** A prompt sent before a reload: keep following it. */
  readonly resume?: { readonly provider: PromptProvider; readonly id: string; readonly amount: number; readonly started: number; readonly viaPaystack: boolean } | null;
  /** The sale total. Prompts take whole shillings. */
  readonly amount: number;
  /** The chosen customer's number. Fills the box until the cashier types another one. */
  readonly defaultPhone?: string;
  /** The customer paid: use this method and code for the sale. */
  readonly onPaid: (method: 'M-Pesa' | 'Airtel Money', code: string) => void;
  readonly className?: string;
  /** This business's customers, to offer linking the sale when the prompted number is theirs. */
  readonly customers?: readonly Customer[];
  /** The sale's customer now, if any. */
  readonly linkedCustomerId?: string | null;
  /** Make this the sale's customer (null = none). Omit to never offer linking. */
  readonly onLinkCustomer?: (customer: Customer | null) => void;
}): ReactElement | null {
  const readiness = usePromptReadiness();
  const isOnline = useTransactionStore((s) => s.isOnline);
  const [open, setOpen] = useState(!!resume);
  const [phone, setPhone] = useState(defaultPhone);
  const [movedTo, setMovedTo] = useState<PromptProvider | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>(resume
    ? { kind: 'waiting', provider: resume.provider, id: resume.id, amount: resume.amount, started: resume.started, viaPaystack: resume.viaPaystack }
    : { kind: 'idle' });
  const [late, setLate] = useState(false);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  // "Not them" for this number (254...), and who the sale had before a link (for Undo).
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [linkedFrom, setLinkedFrom] = useState<{ readonly to: string; readonly prev: string | null } | null>(null);

  // The chosen customer changed: their number replaces one the cashier didn't type. A number
  // with a prompt out (or paid) never changes under the cashier.
  const lastDefault = useRef(defaultPhone);
  useEffect(() => {
    const prev = lastDefault.current;
    if (prev === defaultPhone) return;
    lastDefault.current = defaultPhone;
    const next = promptPhoneAfterCustomerChange({
      phone, prevDefault: prev, nextDefault: defaultPhone, promptOut: phase.kind === 'waiting' || phase.kind === 'paid',
    });
    if (next === null) return;
    if (normalizeKenyanPhone(phone) !== normalizeKenyanPhone(next)) setMovedTo(null);
    setPhone(next);
  }, [defaultPhone, phase.kind, phone]);

  const phoneIndex = useMemo(() => customersByPhone(customers ?? []), [customers]);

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
          setPhase({
            kind: 'failed', message: p.resultMessage || 'The customer did not pay.',
            ...(p.viaPaystack ? { link: { provider: phase.provider, promptId: phase.id } } : {}),
          });
          onEndedRef.current?.();
          return;
        }
        const code = p.receiptNumber ?? '';
        if (p.status === 'Completed' && code && !code.startsWith(STAND_IN_RECEIPT)) {
          setPhase({ kind: 'paid', provider: phase.provider, code, amount: p.amount });
          onPaidRef.current(METHOD[phase.provider], code);
          return;
        }
        // Paid but only the stand-in receipt so far: keep waiting for the real code.
        setLate(p.status === 'Completed' || elapsed > (phase.viaPaystack ? PAYSTACK_PROMPT_MS : GIVE_UP_MS));
      } catch {
        // A weak connection; try again on the next tick. Past the wait, the cashier may stop.
        setLate(elapsed > (phase.viaPaystack ? PAYSTACK_PROMPT_MS : GIVE_UP_MS));
      }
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
    const ready = readiness[target.provider];
    const viaPaystack = ready.state === 'ready' && ready.viaPaystack;
    setBusy(true);
    setLate(false);
    if (onStart && !(await onStart())) {
      setBusy(false);
      return;
    }
    try {
      const { id, uncertain } = await PromptRepository.send(target.provider, {
        phone: target.msisdn, amount, ported: target.ported, forTill: true, description: 'Till sale',
      });
      setPhase({ kind: 'waiting', provider: target.provider, id, amount, started: Date.now(), viaPaystack, uncertain });
      onSent?.(target.provider, id, viaPaystack);
    } catch (e) {
      onEndedRef.current?.();
      // A dropped connection is not a "no": the prompt may have reached the phone. If the
      // customer pays it, the money waits in the till queue and shows under the code box.
      const dropped = isNetworkError(e);
      setPhase({
        kind: 'failed',
        // Only when Paystack refused it: then no prompt is out that could also be paid.
        ...(viaPaystack && e instanceof AppError && REFUSED.includes(e.code ?? '') ? { link: { provider: target.provider } } : {}),
        message: dropped
          ? 'Connection dropped; unsure the prompt arrived. Ask the customer first.'
          : toUserMessage(e, 'The prompt could not be sent. Try again.'),
      });
    } finally {
      setBusy(false);
    }
  };

  /** The customer paid on the link: the sale takes its code, as if the prompt had been paid. */
  const paidByLink = (p: CardPayment): void => {
    const method = p.paidMethod === 'Airtel Money' ? 'Airtel Money' : 'M-Pesa';
    setPhase({ kind: 'paid', provider: method === 'Airtel Money' ? 'airtel' : 'mpesa', code: p.reference, amount: p.amountPaid ?? p.amount });
    onPaidRef.current(method, p.reference);
  };
  /** The link was refused because the old prompt was paid after all: follow it again. */
  const followAgain = async (provider: PromptProvider, promptId?: string): Promise<void> => {
    const p = promptId ? await PromptRepository.get(provider, promptId).catch(() => null) : null;
    if (p?.status === 'Completed') setPhase({ kind: 'waiting', provider, id: p.id, amount: p.amount, started: Date.now(), viaPaystack: true });
  };
  const linkFor = (provider: PromptProvider, promptId?: string): ReactElement => (
    <PayWithLink
      key={`${amount}:${promptId ?? ''}`}
      purpose="sale"
      amount={amount}
      afterPrompt={promptId}
      phone={normalizeKenyanPhone(phone) ?? undefined}
      customerId={linkedCustomerId ?? undefined}
      description="Till sale"
      onPaid={paidByLink}
      onPromptPaid={() => void followAgain(provider, promptId)}
    />
  );

  const stop = (): void => { setPhase({ kind: 'idle' }); setLate(false); onEndedRef.current?.(); };

  // Offer to link the sale once a prompt is out (or paid) to a number that is a customer's.
  const sentTo = phase.kind === 'waiting' || phase.kind === 'paid' ? normalizeKenyanPhone(phone) : null;
  const owners = sentTo && onLinkCustomer ? (phoneIndex.get(sentTo) ?? []) : [];
  const linkedOwner = owners.find((c) => c.id === linkedCustomerId) ?? null;
  const link = (c: Customer): void => {
    setLinkedFrom({ to: c.id, prev: linkedCustomerId });
    onLinkCustomer?.(c);
  };
  const undo = (): void => {
    if (!linkedFrom) return;
    onLinkCustomer?.((customers ?? []).find((c) => c.id === linkedFrom.prev) ?? null);
    setLinkedFrom(null);
    setDismissed(sentTo);
  };
  let offer: ReactElement | null = null;
  if (linkedOwner && linkedFrom?.to === linkedOwner.id) {
    offer = (
      <p className="flex items-center gap-1.5 text-xs text-app-text-muted" role="status">
        <Link2 size={14} className="shrink-0 text-amber-600" aria-hidden="true" />
        <span>Sale linked to <b className="text-app-text">{linkedOwner.name}</b>.</span>
        <button type="button" onClick={undo} className="font-semibold text-app-text-muted hover:text-app-text hover:underline cursor-pointer">
          Undo
        </button>
      </p>
    );
  } else if (owners.length > 0 && !linkedOwner && dismissed !== sentTo) {
    offer = (
      <div className="flex flex-col gap-2 rounded-xl bg-amber-500/10 px-3 py-2.5" role="group" aria-label="Link this sale to a customer">
        <p className="text-xs text-app-text">
          {owners.length === 1
            ? <>This number is <b>{owners[0].name}</b>'s. Link the sale?</>
            : <>{owners.length} customers share this number. Who is paying?</>}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {owners.slice(0, 3).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => link(c)}
              className="flex items-center gap-2 min-h-9 pl-1.5 pr-3 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer hover:bg-amber-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600"
            >
              <span aria-hidden="true" className="grid place-items-center size-6 rounded-md bg-slate-950/10 text-[11px]">
                {c.name.trim().charAt(0).toUpperCase() || '?'}
              </span>
              {owners.length === 1 ? `Link sale to ${firstName(c)}` : c.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setDismissed(sentTo)}
            className="min-h-9 px-2 text-xs font-semibold text-app-text-muted hover:text-app-text hover:underline cursor-pointer"
          >
            Not them
          </button>
        </div>
      </div>
    );
  }

  if (phase.kind === 'paid') {
    return (
      <div className={`flex flex-col gap-2 ${className}`}>
      <div
        className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
        role="status"
      >
        <ProviderLogo provider={phase.provider} size="sm" />
        <CheckCircle2 size={16} aria-hidden="true" />
        <span>
          <b>{PROVIDER_NAMES[phase.provider]}</b> paid{' '}
          {formatCurrency(phase.amount)} code {phase.code}. Finish the sale.
        </span>
      </div>
      {offer}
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
        {normalizeKenyanPhone(phone) ? `Prompt ${phone.trim()}` : 'Prompt the customer\'s phone'}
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
        autoFocus={!target}
      />
      {!whole && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Whole shillings only. Pay manually, type the code.
        </p>
      )}
      {waiting ? (
        <div className="flex flex-col gap-1.5" role="status">
          <p className="flex items-center gap-1.5 text-xs text-app-text-muted">
            <Loader size="inline" px={14} />
            {waitingText(phase.provider, phase.amount, late, isOnline, phase.viaPaystack)}
          </p>
          {phase.uncertain && !late && (
            <p className="text-xs text-amber-700 dark:text-amber-400">Paystack is slow. Check the customer's phone.</p>
          )}
          {phase.amount !== amount && (
            <p className="text-xs text-amber-700 dark:text-amber-400">Total changed. Send a new prompt for {formatCurrency(amount)}.</p>
          )}
          {late && phase.viaPaystack && linkFor(phase.provider, phase.id)}
          {canStopWaiting({ late, isOnline, locks: !!onStart }) && <button type="button" onClick={stop} className="self-start text-xs font-semibold text-app-text-muted hover:text-app-text hover:underline cursor-pointer">
            {phase.viaPaystack ? 'Stop waiting (another number or method)' : 'Stop waiting (another number or pay manually)'}
          </button>}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void send()}
          // A number already filled in from the customer: one more tap (or Enter) sends.
          autoFocus={!!target}
          disabled={!target || busy || !whole}
          className={`flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40 ${target?.provider === 'airtel' ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'}`}
        >
          {busy ? <Loader size="inline" px={14} /> : <Send size={14} aria-hidden="true" />}
          {target ? `Ask ${formatCurrency(amount)} by ${PROVIDER_NAMES[target.provider]}` : `Ask ${formatCurrency(amount)}`}
        </button>
      )}
      {phase.kind === 'failed' && (
        <p className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400" role="alert">
          <XCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" /> {phase.message} {phase.link ? 'Try again, another number, or send a link.' : 'Try again, another number, or pay manually.'}
        </p>
      )}
      {phase.kind === 'failed' && phase.link && linkFor(phase.link.provider, phase.link.promptId)}
      {offer}
    </div>
  );
}
