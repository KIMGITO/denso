// src/features/business/RenewSheet.tsx
// Renewing: how long, which add-ons to keep (an unticked one stops on the due date), and the
// checkout. The server prices it (owner_start_renewal) and refuses when nothing is due soon.
import { useCallback, useEffect, useState } from 'react';
import CheckoutPanel from '../../components/checkout/CheckoutPanel';
import type { ChargeView } from '../../components/checkout/usePlatformCheckout';
import { Checkbox } from '../../components/shared/Checkbox';
import { Segmented } from '../../components/shared/Choice';
import { FormSheet } from '../../components/shared/FormSheet';
import { Field } from '../../components/shared/Input';
import { getSupabase } from '../../services/supabaseClient';
import { moduleName, type PlanModule } from '../../stores/planStore';
import { formatMoney } from '../../utils/money';
import type { MySubscription } from '../../utils/subscription';
import { toUserMessage } from '../../utils/userError';

const PERIODS: Readonly<Record<'monthly' | 'annual', ReadonlyArray<{ id: string; label: string }>>> = {
  monthly: [{ id: '1', label: '1 month' }, { id: '3', label: '3 months' }, { id: '6', label: '6 months' }, { id: '12', label: '12 months' }],
  annual: [{ id: '1', label: '1 year' }, { id: '2', label: '2 years' }],
};
/** Wait this long after the last tick before asking the server for the new price. */
const REPRICE_AFTER_MS = 300;

export default function RenewSheet({ tenantId, sub, modules, onClose, onPaid }: {
  tenantId: string;
  sub: MySubscription;
  modules: PlanModule[];
  onClose: () => void;
  onPaid: () => void;
}) {
  const cycle = (sub.scheduled?.billing_cycle ?? sub.billing_cycle_now) === 'annual' ? 'annual' : 'monthly';
  const [offered] = useState<string[]>(() => sub.scheduled?.addons ?? sub.addon_list.map((a) => a.key));
  const [keep, setKeep] = useState<string[]>(offered);
  const [units, setUnits] = useState('1');
  const [charge, setCharge] = useState<ChargeView | null>(null);
  const [pricing, setPricing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const keepKey = [...keep].sort().join(',');

  useEffect(() => {
    let stale = false;
    setPricing(true);
    const timer = setTimeout(async () => {
      const { data, error: failed } = await getSupabase().rpc('owner_start_renewal', {
        p_tenant_id: tenantId, p_units: Number(units), p_addons: keepKey ? keepKey.split(',') : [],
      });
      if (stale) return;
      setPricing(false);
      setError(failed ? toUserMessage(failed, 'Could not work out the price.') : null);
      if (!failed) setCharge(data as ChargeView);
    }, REPRICE_AFTER_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [tenantId, units, keepKey]);

  const onWaitingChange = useCallback((w: boolean) => setWaiting(w), []);
  const priceOf = (key: string) => {
    const m = modules.find((x) => x.key === key);
    const price = cycle === 'annual' ? m?.addon_annual_price : m?.addon_monthly_price;
    return price == null ? '' : formatMoney(Number(price));
  };

  return (
    <FormSheet title={`Renew ${sub.plan_name ?? 'your plan'}`} onClose={onClose}>
      <fieldset disabled={waiting} className={`space-y-4 ${waiting ? 'opacity-60' : ''}`}>
        <Field label="Pay for" group><Segmented size="sm" value={units} onChange={setUnits} options={[...PERIODS[cycle]]} /></Field>
        {offered.length > 0 && !sub.agreed_price ? (
          <Field label={cycle === 'annual' ? 'Add-ons, a year' : 'Add-ons, a month'} group>
            <ul className="divide-y divide-app-border/60 rounded-xl ring-1 ring-app-border px-3">
              {offered.map((key) => (
                <li key={key} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                  <Checkbox
                    checked={keep.includes(key)}
                    onChange={(on) => setKeep(on ? [...keep, key] : keep.filter((k) => k !== key))}
                    label={moduleName(key)}
                  />
                  <span className="shrink-0 tabular-nums text-app-text-muted">{priceOf(key)}</span>
                </li>
              ))}
            </ul>
          </Field>
        ) : null}
      </fieldset>
      <CheckoutPanel
        charge={charge}
        pricing={pricing && charge !== null}
        pricingError={error}
        onPaid={onPaid}
        onWaitingChange={onWaitingChange}
        offerSaveCard
        paidText="Renewed. The receipt is in Payments."
      />
    </FormSheet>
  );
}
