// src/features/business/AddonsTab.tsx
// Business > Add-ons (the company owner): what the company has and until when, then the modules
// not in the plan (folded), where several can be ticked and paid together. A new add-on is paid
// for the days left to the plan's due date (owner_quote_change); after that it renews with the plan.
// The bar shows the total; the checkout shows each add-on and the dates.
import { useEffect, useState } from 'react';
import CheckoutPanel from '../../components/checkout/CheckoutPanel';
import type { ChargeView } from '../../components/checkout/usePlatformCheckout';
import { Checkbox } from '../../components/shared/Checkbox';
import { FormSheet } from '../../components/shared/FormSheet';
import { InfoFold } from '../../components/shared/InfoFold';
import { Loader } from '../../components/shared/Loader';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { useBusinessStore } from '../../stores/businessStore';
import type { OpenWork } from '../../components/plan/UnfinishedWork';
import { usePlanStore, type PlanModule, type PlanUsage } from '../../stores/planStore';
import { addableModules } from '../../utils/addonPricing';
import { formatMoney } from '../../utils/money';
import { billDay, type MySubscription } from '../../utils/subscription';
import { toUserMessage } from '../../utils/userError';
import { btnMain, btnQuiet, btnSave, card } from '../console/common';
import type { SubscriptionState } from './useSubscription';

/** Sold per branch by us, not for the whole company. */
const PER_BRANCH = 'own_branch_name';
const QUOTE_AFTER_MS = 250;

interface Quote {
  price?: number;
  /** The last day paid for. */
  to?: string;
  no_charge?: boolean;
  /** The next full bill with these add-ons. */
  then: number | null;
}

const per = (cycle: string | null) => (cycle === 'annual' ? 'a year' : 'a month');

/** What the ticked add-ons cost now and on every bill after. */
function useQuote(tenantId: string, sub: MySubscription | null, picked: string[]): { quote: Quote | null; error: string | null } {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = [...picked].sort().join(',');
  const plan = sub?.plan_code_now;
  const cycle = sub?.billing_cycle_now;
  const owned = sub?.addon_list.map((a) => a.key).join(',') ?? '';
  useEffect(() => {
    if (!key || !plan || !cycle) {
      setQuote(null);
      setError(null);
      return undefined;
    }
    let stale = false;
    const timer = setTimeout(async () => {
      const { data, error: failed } = await getSupabase().rpc('owner_quote_change', {
        p_tenant_id: tenantId, p_plan_code: plan, p_billing_cycle: cycle,
        p_addons: [...owned.split(',').filter(Boolean), ...key.split(',')],
      });
      if (stale) return;
      setError(failed ? toUserMessage(failed, 'Could not work out the price.') : null);
      setQuote(failed ? null : (data as Quote));
    }, QUOTE_AFTER_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [tenantId, plan, cycle, owned, key]);
  return { quote, error };
}

function priceText(m: PlanModule, cycle: string | null): string {
  const price = cycle === 'annual' ? m.addon_annual_price : m.addon_monthly_price;
  return price == null ? 'Ask us' : formatMoney(Number(price));
}

export default function AddonsTab({ plan, state, onChoosePlan }: {
  plan: PlanUsage;
  state: SubscriptionState;
  onChoosePlan: () => void;
}) {
  const { sub, busy, run, reload } = state;
  const toast = useNotificationStore((s) => s.showToast);
  const modules = usePlanStore((s) => s.modules);
  const row = usePlanStore((s) => s.catalogue).find((p) => p.code === plan.plan);
  const [picked, setPicked] = useState<string[]>([]);
  const [charge, setCharge] = useState<ChargeView | null>(null);
  const [starting, setStarting] = useState(false);
  const { quote, error } = useQuote(plan.tenant_id, sub, picked);
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  // Stopping an add-on: what its screens still have open, shown before the stop is booked.
  const [stopping, setStopping] = useState<{ key: string; name: string; open: OpenWork[] } | null>(null);

  const cycle = plan.billing_cycle;
  const sellable = plan.kind === 'subscription' && (cycle === 'monthly' || cycle === 'annual') && !sub?.agreed_price;
  const owned = sub?.addon_list ?? [];
  const extras = modules.filter((m) => row && plan.modules.includes(m.key) && !row.modules.includes(m.key) && !plan.addons.includes(m.key));
  const buyable = addableModules({ kind: 'subscription', modules: plan.modules }, modules).filter((m) => m.key !== PER_BRANCH);
  const buyableKeys = new Set(buyable.map((m) => m.key));
  const missing = modules.filter((m) => !plan.modules.includes(m.key));
  const locked = sub?.scheduled?.paid === true;

  const base = sub?.scheduled?.addons ?? owned.map((a) => a.key);
  const book = (addons: string[]) => run('owner_schedule_change', {
    p_plan_code: sub?.scheduled?.plan_code ?? sub?.plan_code_now,
    p_billing_cycle: sub?.scheduled?.billing_cycle ?? sub?.billing_cycle_now,
    p_addons: addons,
  }, 'Could not change that add-on.');

  const askStop = async (key: string, name: string) => {
    const left = base.filter((k) => k !== key);
    const { data, error: failed } = businessId
      ? await getSupabase().rpc('addon_open_work', { p_business_id: businessId, p_modules: [key], p_company: true })
      : { data: [], error: null };
    const open = !failed && Array.isArray(data) ? (data as OpenWork[]) : [];
    if (open.length === 0) return void book(left);
    setStopping({ key, name, open });
  };

  const pay = async () => {
    setStarting(true);
    const { data, error: failed } = await getSupabase().rpc('start_upgrade_checkout', {
      p_tenant_id: plan.tenant_id, p_plan_code: sub?.plan_code_now, p_billing_cycle: sub?.billing_cycle_now,
      p_addons: [...owned.map((a) => a.key), ...picked],
    });
    setStarting(false);
    if (failed) toast('Add-ons', toUserMessage(failed, 'Could not start the payment.'), undefined, 'error');
    else if ((data as ChargeView | null)?.id) setCharge(data as ChargeView);
  };
  const paid = () => {
    setPicked([]);
    void reload();
  };

  if (!sub && !state.failed) return <Loader />;

  return (
    <div className="space-y-4">
      <section className={`${card} space-y-1`}>
        <h3 className="text-sm font-semibold">Your add-ons</h3>
        {owned.length === 0 && extras.length === 0 ? <p className="text-[13px] text-app-text-muted">None yet.</p> : null}
        <ul className="divide-y divide-app-border/60">
          {owned.map((a) => (
            <li key={a.key} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium">{a.name}</p>
                <p className={`text-xs tabular-nums ${a.stops ? 'font-semibold text-amber-600' : 'text-app-text-muted'}`}>
                  {a.until ? `${a.stops ? 'Stops after' : 'Paid to'} ${billDay(a.until)}` : ''}
                </p>
              </div>
              <span className="shrink-0 text-right text-[13px] tabular-nums">
                {a.price == null ? '' : formatMoney(Number(a.price))}
                <span className="block text-[11px] text-app-text-muted">{per(cycle)}</span>
              </span>
              {sellable && !locked ? (
                <button
                  type="button"
                  className={`${btnQuiet} shrink-0`}
                  disabled={busy}
                  aria-label={`${a.stops ? 'Keep' : 'Stop'} ${a.name}`}
                  onClick={() => void (a.stops ? book([...base, a.key]) : askStop(a.key, a.name))}
                >
                  {a.stops ? 'Keep' : 'Stop'}
                </button>
              ) : null}
            </li>
          ))}
          {extras.map((m) => (
            <li key={m.key} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
              <span className="font-medium">{m.name}</span>
              <span className="text-xs text-app-text-muted">Added by us, free</span>
            </li>
          ))}
        </ul>
      </section>

      {missing.length > 0 ? (
        <InfoFold title={`Not in your plan (${missing.length})`}>
          <div className="space-y-3">
            {sellable ? null : (
              <div className="flex justify-end"><button type="button" className={btnMain} onClick={onChoosePlan}>Choose a plan first</button></div>
            )}
            <ul className="divide-y divide-app-border/60">
              {missing.map((m) => {
                const can = sellable && buyableKeys.has(m.key);
                return (
                  <li key={m.key} className="flex items-center justify-between gap-3 py-2.5 text-[13px] text-app-text">
                    {can ? (
                      <Checkbox
                        checked={picked.includes(m.key)}
                        onChange={(on) => setPicked(on ? [...picked, m.key] : picked.filter((k) => k !== m.key))}
                        label={m.name}
                      />
                    ) : <span>{m.name}</span>}
                    <span className="shrink-0 tabular-nums text-app-text-muted">
                      {m.key !== PER_BRANCH && buyableKeys.has(m.key) ? `${priceText(m, cycle)} ${per(cycle)}` : 'Ask us'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </InfoFold>
      ) : null}

      {picked.length > 0 ? (
        <section className={`${card} sticky bottom-2 z-10 flex items-center gap-3 shadow-lg`} aria-live="polite">
          <div className="min-w-0 flex-1 tabular-nums">
            {error ? <p className="text-xs font-semibold text-red-600">{error}</p> : null}
            {!quote && !error ? <Loader size="inline" label="Working out the price…" /> : null}
            {quote?.no_charge ? <p className="text-[13px]">Already paid for.</p> : null}
            {quote?.price != null ? (
              <>
                <p className="text-base font-semibold">{formatMoney(Number(quote.price))}</p>
                <p className="text-xs text-app-text-muted">
                  {picked.length === 1 ? '1 add-on' : `${picked.length} add-ons`}{quote.to ? `, to ${billDay(quote.to)}` : ''}
                </p>
                {quote.then == null ? null : (
                  <p className="text-xs text-app-text-muted">Next bills {formatMoney(Number(quote.then))} {per(cycle)}</p>
                )}
              </>
            ) : null}
          </div>
          {quote?.price != null ? (
            <button type="button" className={`${btnSave} shrink-0`} disabled={starting} onClick={pay}>{starting ? 'Starting…' : 'Pay'}</button>
          ) : null}
        </section>
      ) : null}

      {charge ? (
        <FormSheet title="Add-ons" onClose={() => setCharge(null)}>
          <CheckoutPanel charge={charge} onPaid={paid} offerSaveCard paidText="They are on. Receipt is in Payments." />
        </FormSheet>
      ) : null}
      {stopping ? (
        <FormSheet
          title={`Stop ${stopping.name}?`}
          subtitle="These are still open"
          onClose={() => setStopping(null)}
          footer={<>
            <button type="button" className={btnQuiet} onClick={() => setStopping(null)}>Keep it</button>
            <button type="button" className={btnMain} disabled={busy}
              onClick={() => { const key = stopping.key; setStopping(null); void book(base.filter((k) => k !== key)); }}>Stop anyway</button>
          </>}
        >
          <ul className="space-y-1 text-[13px]">
            {stopping.open.map((w) => (
              <li key={`${w.kind}-${w.id}`}>{w.branch}: {w.title} · {w.detail}</li>
            ))}
          </ul>
          <p className="text-xs text-app-text-muted">After it stops they show on Home, where they can still be finished.</p>
        </FormSheet>
      ) : null}
    </div>
  );
}
