// src/components/checkout/CompanyCheckoutGate.tsx
// A company created and not paid for yet (status 'awaiting_payment', 20261231016) opens on this
// screen instead of the app. The owner can still change the plan, monthly/yearly and add-ons; the
// server prices each change (start_company_checkout). The database blocks every other change until
// the money is in, and this screen goes away when the plan reloads as active. Not paid within
// 7 days, the company and the owner's unused sign-in are deleted (run_unpaid_company_cleanup).

import { useEffect, useMemo, useState } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import SearchableDropdown from '../SearchableDropdown';
import { Segmented } from '../shared/Choice';
import { Loader } from '../shared/Loader';
import CheckoutStep from './CheckoutStep';
import { usePlanStore, type PlanUsage } from '../../stores/planStore';
import { useAuthStore } from '../../stores/authStore';
import { useBusinessStore } from '../../stores/businessStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { addableModules } from '../../utils/addonPricing';
import { formatMoney } from '../../utils/money';
import { setConsoleOpen } from '../../utils/platformConsole';

type Cycle = 'monthly' | 'annual';

const MS_PER_DAY = 86_400_000;

/** The deletion warning, with the last day to pay when the server sends it. */
function deleteNote(lastDay: string | null | undefined): string {
  const tail = 'Your sign-in is deleted too unless used elsewhere.';
  if (!lastDay) return `Unpaid for 7 days, it is deleted. ${tail}`;
  const end = new Date(`${lastDay}T23:59:59+03:00`);
  const left = Math.max(Math.ceil((end.getTime() - Date.now()) / MS_PER_DAY), 0);
  const when = new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric' }).format(end);
  const days = left === 1 ? 'today is the last day' : `${left} days left`;
  return `Unpaid: deleted after ${when} (${days}). ${tail}`;
}

export default function CompanyCheckoutGate({ plan, isPlatformAdmin = false }: { plan: PlanUsage; isPlatformAdmin?: boolean }) {
  const catalogue = usePlanStore((s) => s.catalogue);
  const modules = usePlanStore((s) => s.modules);
  const businesses = useBusinessStore((s) => s.businesses);
  const activeId = useBusinessStore((s) => s.activeBusinessId);
  const [planCode, setPlanCode] = useState(plan.plan);
  const [cycle, setCycle] = useState<Cycle>(plan.billing_cycle === 'annual' ? 'annual' : 'monthly');
  const [addons, setAddons] = useState<string[]>(plan.addons ?? []);

  useEffect(() => {
    usePlanStore.getState().loadCatalogue().catch(() => {});
  }, []);

  const buyable = useMemo(
    () => catalogue.filter((p) => p.active && p.is_public && p.kind === 'subscription'
      && (cycle === 'annual' ? p.annual_price : p.monthly_price) != null),
    [catalogue, cycle],
  );
  const chosen = catalogue.find((p) => p.code === planCode) ?? null;
  const addable = chosen ? addableModules(chosen, modules) : [];
  const others = businesses.filter((b) => b.id !== activeId);

  const choosePlan = (code: string) => {
    setPlanCode(code);
    const next = catalogue.find((p) => p.code === code);
    // Add-ons the new plan already has, or can't take, drop off.
    if (next) setAddons((list) => list.filter((key) => addableModules(next, modules).some((m) => m.key === key)));
  };

  const onPaid = () => {
    useNotificationStore.getState().showToast('Business open', `${plan.company_name} is paid for and ready to use.`, undefined, 'success');
    void usePlanStore.getState().loadPlan(undefined, true);
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-app-bg text-app-text">
      <div className="mx-auto w-full max-w-xl flex flex-col gap-5 px-4 pt-[calc(1.25rem+var(--inset-top))] pb-[calc(2rem+var(--inset-bottom))]">
        <header className="flex items-center gap-2.5">
          <img src="/denso.svg" alt="" className="h-9 w-9 rounded-xl border border-amber-500/30 object-cover" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold truncate">Pay to open {plan.company_name}</h2>
            <p className="text-xs text-app-text-muted">Business created. It opens when payment arrives.</p>
          </div>
        </header>

        {!plan.is_company_owner ? (
          <p className="rounded-2xl ring-1 ring-app-border bg-app-card p-4 text-sm">
            It opens when the owner pays.
          </p>
        ) : !chosen ? (
          <Loader label="Loading the plan…" />
        ) : (
          <>
            <section className="rounded-2xl ring-1 ring-app-border bg-app-card p-4 flex flex-col gap-3">
              <h4 className="text-xs font-bold">Plan</h4>
              <SearchableDropdown
                items={buyable.map((p) => {
                  const price = cycle === 'annual' ? p.annual_price : p.monthly_price;
                  return { id: p.code, label: `${p.name}, ${formatMoney(Number(price))} ${cycle === 'annual' ? 'a year' : 'a month'}` };
                })}
                selectedValue={planCode}
                onChange={choosePlan}
                placeholder="Choose a plan..."
              />
              <Segmented<Cycle>
                ariaLabel="How often to pay"
                value={cycle}
                onChange={setCycle}
                options={[
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'annual', label: 'Yearly' },
                ]}
              />
            </section>
            <CheckoutStep
              mode="company"
              tenantId={plan.tenant_id}
              plan={chosen}
              cycle={cycle}
              addable={addable}
              addons={addons}
              onAddonsChange={setAddons}
              onPaid={onPaid}
              onSendChange={() => {}}
              sending={false}
              sendError=""
            />
          </>
        )}

        <div className="flex flex-col items-center gap-2 pt-2">
          {/* A platform admin with an unpaid company of their own is never locked out of the console. */}
          {isPlatformAdmin && (
            <button
              type="button"
              onClick={() => setConsoleOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 px-4 py-2 text-xs font-bold text-amber-700 hover:bg-amber-500/10 cursor-pointer"
            >
              <ShieldCheck size={13} aria-hidden /> Go to admin console
            </button>
          )}
          {others.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => void useAuthStore.getState().switchBusiness(b.id)}
              className="text-xs font-semibold text-app-text-muted hover:text-app-text underline underline-offset-2 cursor-pointer"
            >
              Open {b.name} instead
            </button>
          ))}
          <button
            type="button"
            onClick={() => void useAuthStore.getState().logout()}
            className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-700 cursor-pointer"
          >
            <LogOut size={12} aria-hidden /> Sign out
          </button>
          <p className="text-[11px] text-app-text-muted text-center max-w-sm">
            {deleteNote(plan.unpaid_delete_on)}
          </p>
        </div>
      </div>
    </div>
  );
}
