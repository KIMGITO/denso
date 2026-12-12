// src/components/plan/PayPlatformSheet.tsx
// The company owner pays us for the plan, an add-on or maintenance, online (20261231012).
// The amount is fixed by the server: the owner picks how many months or years, then pays in the
// shared checkout (components/checkout: M-Pesa prompt, card, or Google Pay / Apple Pay through
// Paystack's page). The customer pays Paystack's processing fee on top, shown before they pay.
// Plan time and plan changes switch on when paid (20261231037); add-ons and maintenance wait for
// our approval. Paying the plan by card can save the card to renew automatically.

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { FormSheet } from '../shared/FormSheet';
import { Field } from '../shared/Input';
import { Segmented } from '../shared/Choice';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { formatMoney } from '../../utils/money';
import { toUserMessage } from '../../utils/userError';
import { Loader } from '@/src/components/shared/Loader';
import CheckoutPanel from '../checkout/CheckoutPanel';
import type { ChargeView } from '../checkout/usePlatformCheckout';

const PERIODS: Record<'monthly' | 'annual', Array<{ id: string; label: string }>> = {
  monthly: [{ id: '1', label: '1 month' }, { id: '3', label: '3 months' }, { id: '6', label: '6 months' }, { id: '12', label: '12 months' }],
  annual: [{ id: '1', label: '1 year' }, { id: '2', label: '2 years' }],
};
const KIND_TEXT: Record<ChargeView['kind'], string> = {
  subscription: 'Plan', addon: 'Add-on', maintenance: 'Maintenance', signup: 'New company', upgrade: 'Plan change',
};

function chargeLabel(charge: ChargeView): string {
  if (charge.kind !== 'subscription') return `${KIND_TEXT[charge.kind]}${charge.note ? `: ${charge.note}` : ''}`;
  const units = charge.units ?? 1;
  return `${KIND_TEXT.subscription}: ${units} ${charge.billing_cycle === 'annual' ? 'year' : 'month'}${units === 1 ? '' : 's'}`;
}

/** One charge: waiting for approval, approved, or the checkout to pay it. */
function ChargeCard({ charge, onChanged }: { charge: ChargeView; onChanged: () => void }) {
  const label = chargeLabel(charge);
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
    <div className="space-y-2">
      <p className="text-sm font-semibold">{label}</p>
      <CheckoutPanel
        charge={charge}
        onPaid={onChanged}
        offerSaveCard={charge.kind === 'subscription' || charge.kind === 'upgrade'}
        paidText={charge.kind === 'upgrade' || charge.kind === 'subscription'
          ? 'Paid and switched on. A receipt is on its way to your email.'
          : 'We check it and email you a receipt once it is approved.'}
      />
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
  const [charges, setCharges] = useState<ChargeView[] | null>(null);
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
    setCharges((data as ChargeView[]) ?? []);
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
          Pay by M-Pesa, card, Google Pay or Apple Pay. The amount is set by us, and Paystack's processing fee is shown before you pay. Plan time switches on as soon as it is paid, and you get a receipt by email. Pay by card and tick "Renew automatically" to have the next bill charged for you.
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
