// src/components/plan/PayPlatformSheet.tsx
// The company owner pays us for the plan, an add-on or maintenance, online (20261231012).
// The amount is fixed by the server: the owner picks how many months or years and the way to pay
// (M-Pesa STK push to their phone, or card on Paystack's page). The customer pays Paystack's
// processing fee on top, shown before they pay. Nothing is switched on until we approve it.

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { FormSheet } from '../shared/FormSheet';
import { Field, TextInput } from '../shared/Input';
import { Segmented } from '../shared/Choice';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { formatMoney } from '../../utils/money';
import { toUserMessage } from '../../utils/userError';
import { Loader } from '@/src/components/shared/Loader';

type Channel = 'mpesa' | 'card';

interface Quote {
  fee: number;
  total: number;
}

interface Charge {
  id: string;
  kind: 'subscription' | 'addon' | 'maintenance';
  units: number | null;
  module_key: string | null;
  billing_cycle: 'monthly' | 'annual' | null;
  price: number;
  note: string | null;
  status: 'open' | 'paid' | 'approved';
  paid: number;
  remaining: number;
  quotes: Record<Channel, Quote> | null;
}

interface StartResult {
  success: boolean;
  reference: string;
  channel: Channel;
  amount: number;
  authorizationUrl: string | null;
  message: string | null;
}

const POLL_MS = 4000;
const MS_PER_MINUTE = 60_000;
const GIVE_UP_MINUTES = 5;
const GIVE_UP_MS = GIVE_UP_MINUTES * MS_PER_MINUTE;
const PERIODS: Record<'monthly' | 'annual', Array<{ id: string; label: string }>> = {
  monthly: [{ id: '1', label: '1 month' }, { id: '3', label: '3 months' }, { id: '6', label: '6 months' }, { id: '12', label: '12 months' }],
  annual: [{ id: '1', label: '1 year' }, { id: '2', label: '2 years' }],
};
const KIND_TEXT: Record<Charge['kind'], string> = { subscription: 'Plan', addon: 'Add-on', maintenance: 'Maintenance' };
const PAY_BUTTON: Record<Channel, string> = { mpesa: 'Send the M-Pesa prompt', card: 'Pay by card' };
const CHANNEL_OPTIONS: Array<{ id: Channel; label: string }> = [{ id: 'mpesa', label: 'M-Pesa' }, { id: 'card', label: 'Card' }];

/** The message the server sent with a failed call. */
async function failure(error: unknown): Promise<string> {
  const response = (error as { context?: Response } | null)?.context;
  if (response && typeof response.json === 'function') {
    const body = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
    const text = body?.error ?? body?.message;
    if (text) return text;
  }
  return toUserMessage(error, 'That did not work. Please try again.');
}

function ChargeCard({ charge, onChanged }: { charge: Charge; onChanged: () => void }) {
  const toast = useNotificationStore((s) => s.showToast);
  const [channel, setChannel] = useState<Channel>('mpesa');
  const [phone, setPhone] = useState('');
  const [waiting, setWaiting] = useState<StartResult | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);

  const stopPolling = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stopPolling, [stopPolling]);

  const check = useCallback(async (reference: string) => {
    const { data } = await getSupabase().functions.invoke('platform-pay', { body: { action: 'status', reference } });
    const status = (data as { status?: string } | null)?.status;
    if (status === 'paid') {
      stopPolling();
      setWaiting(null);
      toast('Payment', 'Payment received. We will confirm it as soon as it is approved.', undefined, 'success');
      onChanged();
    } else if (status === 'failed' || Date.now() - startedAt.current > GIVE_UP_MS) {
      stopPolling();
      setWaiting(null);
      toast('Payment', 'The payment was not completed. Nothing was charged. You can try again.', undefined, 'error');
      onChanged();
    }
  }, [onChanged, stopPolling, toast]);

  const start = async () => {
    setBusy(true);
    const { data, error } = await getSupabase().functions.invoke('platform-pay', {
      body: { action: 'start', chargeId: charge.id, channel, phone, returnUrl: window.location.href },
    });
    setBusy(false);
    if (error) {
      toast('Payment', await failure(error), undefined, 'error');
      return;
    }
    const result = data as StartResult;
    setWaiting(result);
    startedAt.current = Date.now();
    if (result.authorizationUrl) window.open(result.authorizationUrl, '_blank', 'noopener');
    stopPolling();
    timer.current = setInterval(() => void check(result.reference), POLL_MS);
  };

  const label = charge.kind === 'subscription'
    ? `${KIND_TEXT.subscription}: ${charge.units ?? 1} ${charge.billing_cycle === 'annual' ? 'year' : 'month'}${(charge.units ?? 1) === 1 ? '' : 's'}`
    : `${KIND_TEXT[charge.kind]}${charge.note ? `: ${charge.note}` : ''}`;
  const quote = charge.quotes?.[channel];
  const mpesaReady = channel !== 'mpesa' || phone.trim().length > 0;

  if (charge.status === 'paid') {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3 text-xs space-y-1">
        <p className="font-semibold flex items-center gap-1.5"><Clock size={13} aria-hidden /> {label}</p>
        <p className="text-app-text-muted">{formatMoney(charge.price)} paid. We are checking it and will email you when it is approved. Nothing changes on your account until then.</p>
      </div>
    );
  }
  if (charge.status === 'approved') {
    return (
      <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-3 text-xs space-y-1">
        <p className="font-semibold flex items-center gap-1.5"><CheckCircle2 size={13} aria-hidden /> {label}</p>
        <p className="text-app-text-muted">{formatMoney(charge.price)} paid and approved.</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-app-border bg-app-card p-3 space-y-3 text-sm">
      <div>
        <p className="font-semibold">{label}</p>
        <p className="text-[11px] text-app-text-muted">
          {formatMoney(charge.price)}{charge.paid > 0 ? `   ${formatMoney(charge.paid)} paid, ${formatMoney(charge.remaining)} to go` : ''}
        </p>
      </div>
      {waiting ? (
        <div className="space-y-2 text-xs">
          <p className="font-semibold">{waiting.message ?? 'Finish the payment on the Paystack page that opened.'}</p>
          <p className="text-app-text-muted">Waiting for {formatMoney(waiting.amount)}. This page updates by itself.</p>
          {waiting.authorizationUrl ? (
            <a className="font-semibold text-amber-600 underline" href={waiting.authorizationUrl} target="_blank" rel="noopener noreferrer">Open the Paystack page again</a>
          ) : null}
        </div>
      ) : (
        <>
          <Field label="Pay with" group><Segmented<Channel> size="sm" value={channel} onChange={setChannel} options={CHANNEL_OPTIONS} /></Field>
          {channel === 'mpesa' ? (
            <Field label="M-Pesa number"><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" inputMode="tel" /></Field>
          ) : null}
          {quote ? (
            <p className="text-xs text-app-text-muted tabular-nums">
              {formatMoney(charge.remaining)} + {formatMoney(quote.fee)} processing fee = <span className="font-bold text-app-text">{formatMoney(quote.total)}</span>.
              The amount is fixed and can't be changed.
            </p>
          ) : null}
          <button
            type="button"
            disabled={busy || !quote || !mpesaReady}
            onClick={start}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Starting...' : PAY_BUTTON[channel]}
          </button>
        </>
      )}
    </div>
  );
}

export default function PayPlatformSheet({ tenantId, cycle, onClose }: {
  tenantId: string;
  /** How the company pays: only monthly and yearly plans can be paid online. */
  cycle: string | null;
  onClose: () => void;
}) {
  const toast = useNotificationStore((s) => s.showToast);
  const [charges, setCharges] = useState<Charge[] | null>(null);
  const [units, setUnits] = useState('1');
  const [busy, setBusy] = useState(false);
  const payCycle = cycle === 'monthly' || cycle === 'annual' ? cycle : null;

  const load = useCallback(async () => {
    const { data, error } = await getSupabase().rpc('my_platform_charges', { p_tenant_id: tenantId });
    if (error) {
      toast('Payment', toUserMessage(error, 'Could not load your payments.'), undefined, 'error');
      setCharges([]);
      return;
    }
    setCharges((data as Charge[]) ?? []);
  }, [tenantId, toast]);
  useEffect(() => {
    load();
  }, [load]);

  const startPlan = async () => {
    setBusy(true);
    const { error } = await getSupabase().rpc('owner_start_charge', { p_tenant_id: tenantId, p_kind: 'subscription', p_units: Number(units) });
    setBusy(false);
    if (error) {
      toast('Payment', toUserMessage(error, 'Could not start the payment.'), undefined, 'error');
      return;
    }
    load();
  };
  const hasOpenPlan = (charges ?? []).some((c) => c.kind === 'subscription' && c.status === 'open');

  return (
    <FormSheet title="Pay us" subtitle="Plan, add-ons and maintenance" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <p className="text-xs text-app-text-muted">
          Pay by M-Pesa or card. The amount is fixed, and Paystack's processing fee is added on top and shown before you pay. We check each payment and email you a receipt once it is approved.
        </p>
        {charges === null ? <Loader /> : null}
        {charges?.map((c) => <ChargeCard key={c.id} charge={c} onChanged={load} />)}
        {charges && charges.length === 0 ? <p className="text-xs text-app-text-muted">Nothing is due. Start a payment for your plan below.</p> : null}
        {payCycle && !hasOpenPlan ? (
          <div className="space-y-2 rounded-2xl border border-app-border p-3">
            <Field label="Pay for" group><Segmented size="sm" value={units} onChange={setUnits} options={PERIODS[payCycle]} /></Field>
            <button
              type="button"
              disabled={busy}
              onClick={startPlan}
              className="px-4 py-2 rounded-xl border border-app-border bg-app-card hover:bg-app-bg text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              Continue
            </button>
          </div>
        ) : null}
        {!payCycle ? <p className="text-xs text-app-text-muted">Your plan is paid another way. Ask us if you want to pay online.</p> : null}
      </div>
    </FormSheet>
  );
}
