// src/features/business/BusinessScreen.tsx
// The Business screen, in tabs: Overview, Plan, Add-ons, Payments, Settings, Support. The tab row
// scrolls sideways on a phone. Plan, Add-ons and Payments are for the company owner only (the
// database refuses anyone else); Settings is branches and business details.
import { useEffect, useMemo, useState } from 'react';
import { Building } from 'lucide-react';
import { Tabs, type TabOption } from '../../components/TabOptions';
import { Loader } from '../../components/shared/Loader';
import { useAuthStore } from '../../stores/authStore';
import { useBusinessStore } from '../../stores/businessStore';
import { usePlan, usePlanReady, usePlanStore } from '../../stores/planStore';
import { consumePayLink } from '../../utils/payLink';
import { setPaySection } from '../../utils/payReturn';
import BusinessManagementView from '../BusinessManagementView';
import AddonsTab from './AddonsTab';
import OverviewTab from './OverviewTab';
import PaymentsTab from './PaymentsTab';
import PlanTab from './PlanTab';
import RenewSheet from './RenewSheet';
import SupportTab from './SupportTab';
import { useSubscription } from './useSubscription';

type BusinessTab = 'overview' | 'plan' | 'addons' | 'payments' | 'settings' | 'support';
const SECTION_KEY = 'kkm_business_section';
const ALL_TABS: ReadonlyArray<BusinessTab> = ['overview', 'plan', 'addons', 'payments', 'settings', 'support'];

/** The tab another screen asked for ("See plan"), once. */
function askedTab(): BusinessTab {
  try {
    const asked = sessionStorage.getItem(SECTION_KEY);
    sessionStorage.removeItem(SECTION_KEY);
    return ALL_TABS.find((t) => t === asked) ?? 'overview';
  } catch {
    return 'overview';
  }
}

export default function BusinessScreen() {
  const plan = usePlan();
  const planReady = usePlanReady();
  const modules = usePlanStore((s) => s.modules);
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const branch = useBusinessStore((s) => s.businesses.find((b) => b.id === s.activeBusinessId));
  const isOwnerRole = useAuthStore((s) => s.currentEmployee?.role === 'Owner');
  const [wanted, setWanted] = useState<BusinessTab>(askedTab);
  const [renewing, setRenewing] = useState(false);
  const [paidCount, setPaidCount] = useState(0);

  // An older server without plans: branches and details only.
  const billed = !!plan && !plan.legacy;
  const owner = billed && plan.is_company_owner;
  const state = useSubscription(owner ? plan.tenant_id : null);
  const { sub } = state;

  useEffect(() => {
    usePlanStore.getState().loadPlan(undefined, true).catch(() => {});
    usePlanStore.getState().loadCatalogue().catch(() => {});
  }, []);

  // A renewal email's Pay now opens the plan with the renewal ready.
  const [payLink, setPayLink] = useState(consumePayLink);
  useEffect(() => {
    if (!payLink || !sub) return;
    setPayLink(false);
    setWanted('plan');
    if (sub.can_renew && sub.renew_open) setRenewing(true);
  }, [payLink, sub]);

  const tabs = useMemo<TabOption<BusinessTab>[]>(() => [
    ...(billed ? [{ id: 'overview' as const, label: 'Overview' }] : []),
    ...(owner ? [
      { id: 'plan' as const, label: 'Plan', shortcut: 'business-plan' },
      { id: 'addons' as const, label: 'Add-ons', shortcut: 'business-addons' },
      { id: 'payments' as const, label: 'Payments', shortcut: 'business-payments' },
    ] : []),
    { id: 'settings' as const, label: 'Settings', within: 'new' },
    ...(isOwnerRole ? [{ id: 'support' as const, label: 'Support' }] : []),
  ], [billed, owner, isOwnerRole]);
  const tab = tabs.some((t) => t.id === wanted) ? wanted : tabs[0].id;
  // Paying from here leaves the app; the result brings them back to this tab.
  useEffect(() => {
    setPaySection(tab);
    return () => setPaySection(null);
  }, [tab]);

  const paid = () => {
    setPaidCount((n) => n + 1);
    void state.reload();
  };

  if (!planReady) return <Loader size="page" />;

  return (
    <div className="flex h-full flex-col bg-app-bg text-app-text font-sans">
      <header className="shrink-0 px-4 pt-4">
        <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold font-display">
          <Building size={16} className="text-amber-500" aria-hidden /> Business
        </h2>
        <Tabs<BusinessTab> tabs={tabs} activeTab={tab} onChange={setWanted} className="!pb-2" />
      </header>
      {tab === 'settings' ? (
        <div className="min-h-0 flex-1"><BusinessManagementView /></div>
      ) : (
        <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-4 pb-nav">
          <div className="mx-auto max-w-2xl">
            {tab === 'overview' && plan && businessId ? (
              <OverviewTab plan={plan} sub={sub} logo={branch?.logoUrl} businessId={businessId} onOpen={setWanted} />
            ) : null}
            {tab === 'plan' && plan && businessId ? (
              <PlanTab plan={plan} businessId={businessId} state={state} onRenew={() => setRenewing(true)} />
            ) : null}
            {tab === 'addons' && plan ? <AddonsTab plan={plan} state={state} onChoosePlan={() => setWanted('plan')} /> : null}
            {tab === 'payments' && plan ? <PaymentsTab tenantId={plan.tenant_id} reloadKey={paidCount} onPaid={paid} /> : null}
            {tab === 'support' && businessId ? <SupportTab businessId={businessId} /> : null}
          </div>
        </div>
      )}
      {renewing && sub && plan ? (
        <RenewSheet tenantId={plan.tenant_id} sub={sub} modules={modules} onClose={() => setRenewing(false)} onPaid={paid} />
      ) : null}
    </div>
  );
}
