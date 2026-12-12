// src/components/checkout/CheckoutStep.tsx
// The checkout page after choosing a plan: the add-ons (ticking one re-prices the charge on the
// server, so the M-Pesa prompt is for the new total) and the checkout itself.
//   new company  -> start_checkout; paid -> the business set-up form opens (older flow).
//   company      -> start_company_checkout: the company exists, locked until this is paid
//                   (20261231016); paid -> it opens.
//   change plan  -> start_upgrade_checkout (pro-rata to the paid-up date); paid -> switched on.
//                   A cheaper choice costs nothing now and is sent as a request instead.

import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { getSupabase } from '../../services/supabaseClient';
import type { PlanModule, PlanRow } from '../../stores/planStore';
import { formatMoney } from '../../utils/money';
import { toUserMessage } from '../../utils/userError';
import { Checkbox } from '../shared/Checkbox';
import CheckoutPanel from './CheckoutPanel';
import type { ChargeView } from './usePlatformCheckout';

type Cycle = 'monthly' | 'annual';
/** Wait this long after the last tick before asking the server for the new price. */
const REPRICE_AFTER_MS = 300;

const PAID_TEXT: Readonly<Record<'new' | 'change' | 'company', string>> = {
  new: 'Next, tell us about your business.',
  change: 'Your plan and add-ons are switched on. A receipt is on its way to your email.',
  company: 'Your business is open. A receipt is on its way to your email.',
};

const per = (cycle: Cycle) => (cycle === 'annual' ? 'a year' : 'a month');

export default function CheckoutStep({
  mode, tenantId, plan, cycle, addable, addons, onAddonsChange, onBack, onPaid, onSendChange, sending, sendError,
}: {
  mode: 'new' | 'change' | 'company';
  tenantId?: string;
  plan: PlanRow;
  cycle: Cycle;
  addable: PlanModule[];
  addons: string[];
  onAddonsChange: (addons: string[]) => void;
  /** No back arrow when there is nowhere to go back to (the locked company's checkout). */
  onBack?: () => void;
  onPaid: () => void;
  /** Change mode, nothing to pay: send the change as a request. */
  onSendChange: () => void;
  sending: boolean;
  sendError: string;
}) {
  const [charge, setCharge] = useState<ChargeView | null>(null);
  const [pricing, setPricing] = useState(true);
  const [pricingError, setPricingError] = useState<string | null>(null);
  const [noCharge, setNoCharge] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const addonKey = [...addons].sort().join(',');

  useEffect(() => {
    let stale = false;
    setPricing(true);
    const timer = setTimeout(async () => {
      const supabase = getSupabase();
      const list = addonKey ? addonKey.split(',') : [];
      const priced = () => {
        if (mode === 'company') {
          return supabase.rpc('start_company_checkout', { p_tenant_id: tenantId, p_plan_code: plan.code, p_billing_cycle: cycle, p_addons: list });
        }
        return mode === 'new'
          ? supabase.rpc('start_checkout', { p_plan_code: plan.code, p_billing_cycle: cycle, p_addons: list })
          : supabase.rpc('start_upgrade_checkout', { p_tenant_id: tenantId, p_plan_code: plan.code, p_billing_cycle: cycle, p_addons: list });
      };
      const { data, error } = await priced();
      if (stale) return;
      setPricing(false);
      if (error) {
        // Paid already (another tab, or a prompt finished late): straight on to set-up.
        if ((error as { hint?: string }).hint === 'already_paid') {
          onPaid();
          return;
        }
        setPricingError(toUserMessage(error, 'Could not work out the price. Check your connection and try again.'));
        return;
      }
      setPricingError(null);
      if ((data as { no_charge?: boolean } | null)?.no_charge) {
        setNoCharge(true);
        setCharge(null);
        return;
      }
      setNoCharge(false);
      setCharge(data as ChargeView);
    }, REPRICE_AFTER_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, tenantId, plan.code, cycle, addonKey]);

  const toggle = (key: string) => onAddonsChange(addons.includes(key) ? addons.filter((a) => a !== key) : [...addons, key]);
  const onWaitingChange = useCallback((w: boolean) => setWaiting(w), []);

  return (
    <div className="flex flex-col gap-4 text-app-text">
      <div className="flex items-center gap-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            disabled={waiting}
            className="p-1.5 -ml-1.5 rounded-lg hover:bg-app-bg disabled:opacity-40"
            aria-label="Back to the plan"
          >
            <ArrowLeft size={16} />
          </button>
        ) : null}
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Checkout</h3>
          <p className="text-[11px] text-app-text-muted">
            {plan.name}, paid {cycle === 'annual' ? 'yearly' : 'monthly'}
            {mode === 'new' ? '. Your business details come next.' : ''}
          </p>
        </div>
      </div>

      {addable.length > 0 ? (
        <section className="rounded-2xl ring-1 ring-app-border bg-app-card p-4 flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h4 className="text-xs font-bold">Add-ons</h4>
            {waiting ? <span className="text-[11px] text-app-text-muted">Locked while a payment is on the way</span> : null}
          </div>
          {addable.map((m) => {
            const price = cycle === 'annual' ? m.addon_annual_price : m.addon_monthly_price;
            return (
              <div key={m.key} className="flex items-start gap-2 text-[11px]">
                <Checkbox className="flex-1" checked={addons.includes(m.key)} onChange={() => toggle(m.key)} disabled={waiting} label={m.name} />
                <span className="text-app-text-muted pt-0.5 tabular-nums">{price == null ? 'Ask us' : `${formatMoney(Number(price))} ${per(cycle)}`}</span>
              </div>
            );
          })}
        </section>
      ) : null}

      {noCharge ? (
        <section className="rounded-2xl ring-1 ring-app-border bg-app-card p-4 flex flex-col gap-2 text-xs">
          <p className="font-semibold text-sm">Nothing to pay now</p>
          <p className="text-app-text-muted">
            This costs less than what you pay now, so there is nothing to pay today. It starts on your paid-up date, and the next bill is the new price. Nothing is refunded for time already paid; you can undo it on Plan until then.
          </p>
          {sendError ? <p className="font-semibold text-red-600">{sendError}</p> : null}
          <button
            type="button"
            disabled={sending || pricing}
            onClick={onSendChange}
            className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 text-sm font-semibold cursor-pointer"
          >
            {sending ? 'Booking...' : 'Book the change'}
          </button>
        </section>
      ) : (
        <CheckoutPanel
          charge={charge}
          pricing={pricing && charge !== null}
          pricingError={pricingError}
          onPaid={onPaid}
          onWaitingChange={onWaitingChange}
          paidText={PAID_TEXT[mode]}
        />
      )}
    </div>
  );
}
