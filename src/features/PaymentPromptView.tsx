// src/features/PaymentPromptView.tsx
// Payment Prompts: send an M-Pesa or Airtel Money prompt to a customer's phone in a few taps,
// then follow it live until it is paid or fails. The network comes from the number
// (MobileMoneyPhoneField); nobody picks M-Pesa or Airtel by hand. Recent prompts from both networks sit beside
// it, and tapping one follows it again.
//
// A paid prompt is recorded as a payment by itself (a customer's pays their debt first, then
// tops up their wallet). It isn't a sale: ring the sale up as M-Pesa / Airtel Money at the till,
// or use the prompt for debts and deposits.

import { useEffect, useMemo, useRef, useState } from 'react';
import { openSettings } from './settings/openSettings';
import { NumberInput } from '../components/shared/Input';
import {
  CheckCircle2, Clock, Loader2, RefreshCw, RotateCcw, Send, Smartphone, XCircle, Plus, Settings2,
} from 'lucide-react';
import { create } from 'zustand';
import type { PaymentPrompt, PromptProvider } from '../types';
import { PromptRepository } from '../services/repositories';
import { useAppStore } from '../stores/appStore';
import { useBusinessStore } from '../stores/businessStore';
import { useCustomerStore } from '../stores/customerStore';
import { useUiStore } from '../stores/uiStore';
import { usePaymentMethods } from '../hooks/usePaymentMethods';
import { hasRolePermission } from '../utils/permissions';
import { formatCurrency } from '../utils/helpers';
import { toUserMessage } from '../utils/userError';
import { providerByPrefix } from '../../supabase/functions/shared/kenyaPhone';
import SearchableDropdown from '../components/SearchableDropdown';
import TextInput from '../components/shared/Input';
import MobileMoneyPhoneField, { promptTarget } from '../components/payments/MobileMoneyPhoneField';
import ProviderLogo from '../components/payments/ProviderLogo';
import { PayWithLink } from '../components/payments/PayLinkQr';
import { usePromptReadiness } from '../hooks/usePromptReadiness';
import { Loader } from '@/src/components/shared/Loader';

const WALK_IN = '__walk_in__';
/** Recent prompts stay in the list for an hour after they were sent. */
const LIST_FOR_MS = 60 * 60_000;

export const PROVIDERS: Record<PromptProvider, { name: string; method: 'M-Pesa' | 'Airtel Money'; permission: 'payments.mpesa' | 'payments.airtel'; on: string; ring: string }> = {
  mpesa: { name: 'M-Pesa', method: 'M-Pesa', permission: 'payments.mpesa', on: 'bg-emerald-600 text-white', ring: 'border-emerald-600' },
  airtel: { name: 'Airtel Money', method: 'Airtel Money', permission: 'payments.airtel', on: 'bg-red-600 text-white', ring: 'border-red-600' },
};

/** Opens this screen with the form filled in, from anywhere in the app. */
interface PromptPrefill { customerId?: string; phone?: string; amount?: number; note?: string }
const usePromptPrefill = create<{ prefill: PromptPrefill | null; set: (p: PromptPrefill | null) => void }>((set) => ({
  prefill: null,
  set: (prefill) => set({ prefill }),
}));
export function openPaymentPrompt(prefill: PromptPrefill = {}) {
  usePromptPrefill.getState().set(prefill);
  useUiStore.getState().setActiveTab('prompt');
}

/** Which networks this person may prompt with right now. */
export function usePromptProviders(): PromptProvider[] {
  const { currentEmployee } = useAppStore();
  const role = currentEmployee?.role || 'Guest';
  const methods = usePaymentMethods();
  return (Object.keys(PROVIDERS) as PromptProvider[]).filter(
    (p) => methods.includes(PROVIDERS[p].method) && hasRolePermission(role, PROVIDERS[p].permission),
  );
}

function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function prettyPhone(msisdn: string): string {
  const local = msisdn.replace(/^254/, '0');
  return local.length === 10 ? `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}` : local;
}

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** The result Safaricom (or Airtel) sent back, in one word. */
type Outcome = 'waiting' | 'paid' | 'cancelled' | 'no-answer' | 'failed' | 'not-sent';
function outcomeOf(p: PaymentPrompt): Outcome {
  if (p.status === 'Completed') return 'paid';
  if (p.status === 'Pending') return 'waiting';
  if ((p.resultMessage || '').startsWith('Not sent')) return 'not-sent';
  if (p.resultCode === '1032' || /cancel/i.test(p.resultMessage || '')) return 'cancelled';
  if (p.resultCode === '1037' || p.resultCode === '1019') return 'no-answer';
  return 'failed';
}
const OUTCOME_TEXT: Record<Outcome, string> = {
  waiting: 'Waiting', paid: 'Paid', cancelled: 'Cancelled', 'no-answer': 'No answer', failed: 'Failed', 'not-sent': 'Not sent',
};

function StatusPill({ p }: { p: PaymentPrompt }) {
  const o = outcomeOf(p);
  if (o === 'paid') return <span className="inline-flex items-center gap-1 text-emerald-600 text-xs font-bold shrink-0"><CheckCircle2 size={13} /> Paid</span>;
  if (o === 'waiting') return <span className="inline-flex items-center gap-1 text-amber-600 text-xs font-bold shrink-0"><Clock size={13} /> Waiting</span>;
  return <span className="inline-flex items-center gap-1 text-red-500 text-xs font-bold shrink-0"><XCircle size={13} /> {OUTCOME_TEXT[o]}</span>;
}

function ProviderBadge({ provider }: { provider: PromptProvider }) {
  return <ProviderLogo provider={provider} size="sm" />;
}

// Safaricom's callback decides the result. Prompts stay on the phone about a minute, and the
// callback can come later still, so nothing is judged early. Quiet checks start at 2 minutes;
// the server only settles a prompt from its own query after 3 minutes with no callback.
const AUTO_CHECKS = [120, 180, 240];
const CHECK_AFTER = 45;
const RESEND_AFTER = 180;
/** A prompt through Paystack ends after this long, so a payment link may replace it. */
const PAYSTACK_PROMPT_S = 185;

function Tracker({ prompt, customerName, onAgain, onNew }: {
  prompt: PaymentPrompt;
  customerName: string;
  onAgain: () => void;
  onNew: () => void;
}) {
  const { showToast } = useAppStore();
  const outcome = outcomeOf(prompt);
  const pending = outcome === 'waiting';
  const now = useNow(pending);
  const elapsed = (now - new Date(prompt.createdAt).getTime()) / 1000;
  const [checking, setChecking] = useState(false);
  const [paidSeen, setPaidSeen] = useState(false);
  const autoChecks = useRef(0);

  const check = async (quiet = false) => {
    setChecking(true);
    try {
      const r = await PromptRepository.check(prompt);
      if (r.paid) setPaidSeen(true);
      if (!quiet && r.status === 'Pending') {
        showToast('Still waiting', r.paid ? 'Safaricom says it is paid. The receipt will show in a moment.' : `No result from ${prompt.viaPaystack ? PROVIDERS[prompt.provider].name : 'Safaricom'} yet.`, undefined, 'info');
      }
    } catch (err) {
      if (!quiet) showToast('Check', toUserMessage(err, "Couldn't check. Please try again."), undefined, 'error');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => { autoChecks.current = 0; setPaidSeen(false); }, [prompt.id]);
  useEffect(() => {
    if (!pending) return;
    const due = AUTO_CHECKS[autoChecks.current];
    if (due !== undefined && elapsed >= due) {
      autoChecks.current += 1;
      void check(true);
    }
  }, [pending, Math.floor(elapsed)]); // eslint-disable-line react-hooks/exhaustive-deps

  const p = PROVIDERS[prompt.provider];
  // Paystack sends this prompt for the shop, so its result comes from there, not Safaricom.
  const from = prompt.viaPaystack ? p.name : 'Safaricom';
  const canLink = !!prompt.viaPaystack && !prompt.forTill && (pending ? elapsed > PAYSTACK_PROMPT_S : outcome !== 'paid');
  const tone = outcome === 'paid' ? 'border-emerald-500/60 bg-emerald-500/5' : pending ? 'border-amber-500/50' : 'border-red-500/50 bg-red-500/5';

  return (
    <section className={`bg-app-card border-2 rounded-2xl p-5 sm:p-6 shadow-sm text-center ${tone}`} aria-live="polite">
      <div className="flex justify-center mb-3">
        {outcome === 'paid' ? <CheckCircle2 size={56} className="text-emerald-600" />
          : pending ? <Loader size="inline" px={52} />
          : <XCircle size={56} className="text-red-500" />}
      </div>

      <div className={`text-lg font-bold ${outcome === 'paid' ? 'text-emerald-600' : pending ? 'text-amber-600' : 'text-red-500'}`}>
        {outcome === 'paid' ? 'Paid'
          : pending ? (paidSeen ? 'Paid, getting the receipt…' : 'Waiting for the customer')
          : outcome === 'cancelled' ? 'Cancelled by the customer'
          : outcome === 'no-answer' ? 'No answer, the prompt expired'
          : outcome === 'not-sent' ? 'Prompt not sent'
          : 'Payment failed'}
      </div>
      <div className="text-3xl sm:text-4xl font-bold text-app-text tabular-nums mt-1">{formatCurrency(prompt.amount)}</div>
      <div className="text-base font-semibold text-app-text mt-1 break-words">{customerName}</div>
      <div className="text-sm text-app-text-muted flex items-center justify-center gap-2">
        <ProviderLogo provider={prompt.provider} size="sm" /> {prettyPhone(prompt.phone)}   {p.name}
      </div>

      {outcome === 'paid' && prompt.receiptNumber && (
        <div className="mt-3 inline-flex items-center gap-2 rounded-xl bg-app-bg border border-app-border px-3 py-1.5 text-sm">
          Receipt <span className="font-mono font-semibold text-app-text">{prompt.receiptNumber}</span>
        </div>
      )}
      {outcome === 'paid' && (
        <p className="text-xs text-app-text-muted mt-2">
          {prompt.forTill ? 'Paid at the till: the sale saved with this code takes it.'
            : prompt.customerId ? `Recorded on ${customerName}'s account (debt first, then wallet).` : 'Recorded as a walk-in payment.'}
        </p>
      )}
      {pending && (
        <p className="text-sm text-app-text-muted mt-3">
          <span className="font-mono font-semibold text-amber-600 tabular-nums">{clock(elapsed)}</span>
          {'   '}
          {elapsed < 90 ? `They should see the request on their phone. Waiting for ${from} to confirm.`
            : `Still no result from ${from}. It can take a few minutes; the result updates here by itself.`}
        </p>
      )}
      {!pending && outcome !== 'paid' && prompt.resultMessage && (
        <p className="text-sm text-app-text-muted mt-3">{prompt.resultMessage}</p>
      )}

      {canLink && (
        <PayWithLink
          key={prompt.id}
          className="mt-4 max-w-xs mx-auto"
          purpose="payment"
          amount={prompt.amount}
          afterPrompt={prompt.id}
          phone={prompt.phone}
          customerId={prompt.customerId}
          description={prompt.description}
          onPaid={(paid) => showToast('Paid', `${formatCurrency(paid.amountPaid ?? paid.amount)} by ${paid.paidMethod}. Recorded as a payment.`, undefined, 'success')}
        />
      )}

      <div className="flex flex-wrap justify-center gap-2 mt-5">
        {pending && elapsed >= CHECK_AFTER && (
          <button type="button" onClick={() => void check()} disabled={checking} className="min-h-11 px-4 border border-app-border rounded-xl text-sm font-semibold text-app-text flex items-center gap-2 cursor-pointer disabled:opacity-50">
            <RefreshCw size={14} className={checking ? 'animate-spin' : ''} /> Check now
          </button>
        )}
        {((!pending && outcome !== 'paid') || (pending && elapsed > RESEND_AFTER)) && (
          <button type="button" onClick={onAgain} data-shortcut="prompt-again" className={`min-h-11 px-4 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer ${p.on}`}>
            <RotateCcw size={14} /> Send again
          </button>
        )}
        <button type="button" onClick={onNew} data-shortcut="prompt-new" className="min-h-11 px-4 bg-amber-500 text-slate-950 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer">
          <Plus size={14} /> New prompt
        </button>
      </div>
    </section>
  );
}

export default function PaymentPromptView() {
  const { showToast, currentEmployee } = useAppStore();
  const role = currentEmployee?.role || 'Guest';
  const activeBusinessId = useBusinessStore((s) => s.activeBusinessId);
  const customers = useCustomerStore((s) => s.customers);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const providers = usePromptProviders();
  const canSetUp = hasRolePermission(role, 'payments.configure') || hasRolePermission(role, 'settings.integrations');
  const mayMpesa = hasRolePermission(role, 'payments.mpesa');
  const mayAirtel = hasRolePermission(role, 'payments.airtel');

  const readiness = usePromptReadiness();
  const [movedTo, setMovedTo] = useState<PromptProvider | null>(null);
  const [payer, setPayer] = useState(WALK_IN);
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [followId, setFollowId] = useState<string | null>(null);
  const [prompts, setPrompts] = useState<PaymentPrompt[]>([]);
  const [filter, setFilter] = useState<'all' | 'Pending' | 'Completed' | 'Failed'>('all');
  const phoneRef = useRef<HTMLInputElement>(null);
  const [minuteNow, setMinuteNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setMinuteNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Filled in from elsewhere (a customer's page).
  const prefill = usePromptPrefill((s) => s.prefill);
  useEffect(() => {
    if (!prefill) return;
    setFollowId(null);
    setPayer(prefill.customerId || WALK_IN);
    setPhone(prefill.phone || customers.find((c) => c.id === prefill.customerId)?.phone || '');
    setAmount(prefill.amount ? String(Math.ceil(prefill.amount)) : '');
    setNote(prefill.note || '');
    setMovedTo(null);
    usePromptPrefill.getState().set(null);
  }, [prefill]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setPrompts([]);
    setFollowId(null);
    if (!mayMpesa && !mayAirtel) return;
    return PromptRepository.subscribe({ mpesa: mayMpesa, airtel: mayAirtel }, setPrompts);
  }, [activeBusinessId, mayMpesa, mayAirtel]);

  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const customerItems = useMemo(
    () => [
      { id: WALK_IN, label: 'Walk-in customer', sublabel: 'No account' },
      ...customers.map((c) => ({
        id: c.id,
        label: c.name,
        sublabel: [c.accountNumber && `Acc ${c.accountNumber}`, c.phone, Number(c.debtBalance || 0) > 0 && `owes ${formatCurrency(Number(c.debtBalance))}`].filter(Boolean).join('   '),
      })),
    ],
    [customers],
  );
  const nameOf = (p: PaymentPrompt) => (p.customerId ? customerById.get(p.customerId)?.name || 'Customer' : 'Walk-in');

  const choosePayer = (id: string) => {
    setPayer(id);
    const customer = customerById.get(id);
    if (customer?.phone) { setPhone(customer.phone); setMovedTo(null); }
    if (customer && !amount && Number(customer.debtBalance || 0) > 0) setAmount(String(Math.ceil(Number(customer.debtBalance))));
  };

  // The network comes from the number; null while it is incomplete, invalid or can't be prompted.
  const target = promptTarget(phone, movedTo, readiness);
  const customer = payer !== WALK_IN ? customerById.get(payer) : undefined;
  const debt = Number(customer?.debtBalance || 0);
  const amountNum = Number(amount);
  const canSend = !!target && Number.isInteger(amountNum) && amountNum >= 1 && !sending;

  const send = async (override?: { provider: PromptProvider; phone: string; amount: number; customerId?: string; description?: string; ported?: boolean }) => {
    if (!override && !target) return;
    const req = override || {
      provider: target!.provider,
      phone: target!.msisdn,
      ported: target!.ported,
      amount: amountNum,
      customerId: payer === WALK_IN ? undefined : payer,
      description: note.trim() || undefined,
    };
    setSending(true);
    try {
      const { id, uncertain } = await PromptRepository.send(req.provider, req);
      if (uncertain) showToast('Slow answer', 'Check their phone for the prompt before sending another.', undefined, 'info');
      setFollowId(id);
      setAmount('');
      setNote('');
      // The new row arrives by realtime; fetch now so the tracker opens at once.
      PromptRepository.getRecent({ mpesa: mayMpesa, airtel: mayAirtel }).then(setPrompts).catch(() => {});
    } catch (err) {
      showToast(PROVIDERS[req.provider].name, toUserMessage(err, "Couldn't send the prompt. Please try again."), undefined, 'error');
    } finally {
      setSending(false);
    }
  };

  const followed = followId ? prompts.find((p) => p.id === followId) : undefined;
  const newPrompt = () => {
    setFollowId(null);
    setPayer(WALK_IN);
    setPhone('');
    setMovedTo(null);
    setTimeout(() => phoneRef.current?.focus(), 50);
  };

  const today = new Date().toDateString();
  const todays = prompts.filter((p) => new Date(p.createdAt).toDateString() === today);
  const paidToday = todays.filter((p) => p.status === 'Completed').reduce((s, p) => s + p.amount, 0);
  const waiting = prompts.filter((p) => p.status === 'Pending' && Date.now() - new Date(p.createdAt).getTime() < 5 * 60_000).length;
  // The list shows only the last hour; older prompts drop off by themselves (the records stay).
  const listed = prompts
    .filter((p) => minuteNow - new Date(p.createdAt).getTime() < LIST_FOR_MS)
    .filter((p) => filter === 'all' || p.status === filter)
    .slice(0, 40);

  // Nobody can be prompted: say why and where to fix it.
  if (providers.length === 0) {
    return (
      <div className="h-full overflow-y-auto">
        <div className="max-w-xl mx-auto px-4 pt-8 pb-nav">
          <section className="bg-app-card border border-app-border rounded-2xl p-5 text-center">
            <Smartphone size={28} className="mx-auto text-app-text-muted mb-2" />
            <h2 className="text-base font-bold text-app-text mb-1">No payment prompts available</h2>
            <p className="text-sm text-app-text-muted mb-4">
              {mayMpesa || mayAirtel
                ? 'M-Pesa and Airtel Money are switched off for this business, or not set up yet.'
                : "Your role can't send payment prompts. Ask the admin to allow M-Pesa or Airtel Money prompts under Roles."}
            </p>
            {canSetUp && (
              <button type="button" onClick={() => openSettings(hasRolePermission(role, 'settings.integrations') ? 'mpesa' : 'methods')} className="min-h-10 px-4 bg-amber-500 text-slate-950 font-bold rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer">
                <Settings2 size={14} /> Open payment settings
              </button>
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-6xl mx-auto px-4 pt-4 sm:pt-6 pb-nav grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="flex flex-col gap-4 min-w-0">
          {followed ? (
            <Tracker
              prompt={followed}
              customerName={nameOf(followed)}
              onNew={newPrompt}
              onAgain={() => void send({
                provider: followed.provider,
                ported: providerByPrefix(followed.phone) !== followed.provider,
                phone: followed.phone,
                amount: followed.amount,
                customerId: followed.customerId,
                description: followed.description,
              })}
            />
          ) : followId ? (
            <section className="bg-app-card border border-app-border rounded-2xl p-5 flex items-center gap-3 text-sm text-app-text-muted">
              <Loader size="inline" px={18} /> Opening the prompt…
            </section>
          ) : (
            <form
              className={`bg-app-card border-2 ${target ? PROVIDERS[target.provider].ring : 'border-app-border'} rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col gap-3`}
              onSubmit={(e) => { e.preventDefault(); if (canSend) void send(); }}
            >
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-app-text-muted">Who is paying? (optional)</span>
                <SearchableDropdown
                  items={customerItems}
                  selectedValue={payer}
                  onChange={choosePayer}
                  placeholder="Walk-in customer"
                  searchPlaceholder="Name, phone or account number"
                />
              </label>

              <MobileMoneyPhoneField
                id="prompt-phone"
                inputRef={phoneRef}
                autoFocus
                large
                phone={phone}
                onPhoneChange={setPhone}
                movedTo={movedTo}
                onMovedToChange={setMovedTo}
                readiness={readiness}
                label="Phone number to prompt"
              />

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-app-text-muted">Amount (KSh, whole shillings)</span>
                <NumberInput
                  value={amount}
                  onChange={(n) => setAmount(n == null ? '' : String(n))}
                  min={0}
                  decimals={0}
                  placeholder="500"
                  className="!h-14"
                  inputClassName="!text-2xl font-bold tabular-nums"
                />
                {debt > 0 && (
                  <button type="button" onClick={() => setAmount(String(Math.ceil(debt)))} className="self-start text-xs font-semibold text-amber-600 hover:underline cursor-pointer">
                    Whole debt: {formatCurrency(debt)}
                  </button>
                )}
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-app-text-muted">Note (optional)</span>
                <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. October balance" />
              </label>

              <button
                type="submit"
                disabled={!canSend}
                className={`min-h-12 rounded-xl text-base font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 ${target ? PROVIDERS[target.provider].on : 'bg-app-bg text-app-text-muted border border-app-border'}`}
              >
                {sending ? <Loader size="inline" px={18} /> : <Send size={18} />}
                {sending ? 'Sending…' : `Send ${target ? `${PROVIDERS[target.provider].name} ` : ''}prompt${amountNum > 0 ? `   ${formatCurrency(amountNum)}` : ''}`}
              </button>
              <p className="text-[11px] text-app-text-muted">
                Recorded as a payment once they approve: a customer's pays their debt first, then tops up their wallet.
                It isn't a sale; ring sales up at the till.
              </p>
            </form>
          )}
        </div>

        {/* Recent prompts */}
        <aside className="flex flex-col gap-3 min-w-0">
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-app-card border border-app-border rounded-2xl p-3">
              <div className="text-[10px] font-bold text-app-text-muted">Paid today</div>
              <div className="text-lg font-bold text-app-text tabular-nums">{formatCurrency(paidToday)}</div>
            </div>
            <div className="bg-app-card border border-app-border rounded-2xl p-3">
              <div className="text-[10px] font-bold text-app-text-muted">Waiting now</div>
              <div className={`text-lg font-bold tabular-nums ${waiting > 0 ? 'text-amber-600' : 'text-app-text'}`}>{waiting}</div>
            </div>
          </div>

          <section className="bg-app-card border border-app-border rounded-2xl p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-sm font-bold text-app-text">Recent prompts</h3>
              <span className="text-[11px] text-app-text-muted">Last hour</span>
            </div>
            <div className="flex gap-1 mb-2 overflow-x-auto" role="tablist" aria-label="Show">
              {([['all', 'All'], ['Pending', 'Waiting'], ['Completed', 'Paid'], ['Failed', 'Cancelled or failed']] as const).map(([id, text]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={filter === id}
                  onClick={() => setFilter(id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${filter === id ? 'bg-amber-500 text-slate-950' : 'text-app-text-muted hover:bg-app-bg'}`}
                >
                  {text}
                </button>
              ))}
            </div>
            {listed.length === 0 ? (
              <p className="text-sm text-app-text-muted py-6 text-center">No prompts in the last hour.</p>
            ) : (
              <ul className="divide-y divide-app-border/40">
                {listed.map((p) => (
                  <li key={`${p.provider}-${p.id}`}>
                    <button
                      type="button"
                      onClick={() => setFollowId(p.id)}
                      className={`w-full text-left py-2.5 px-1.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer hover:bg-app-bg ${followId === p.id ? 'bg-amber-500/5' : ''}`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <ProviderBadge provider={p.provider} />
                          <span className="text-sm font-bold text-app-text tabular-nums">{formatCurrency(p.amount)}</span>
                        </div>
                        <div className="text-xs text-app-text-muted truncate">{nameOf(p)}   {prettyPhone(p.phone)}   {when(p.createdAt)}</div>
                      </div>
                      <StatusPill p={p} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
