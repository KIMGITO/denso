// src/features/business/OverviewTab.tsx
// Business > Overview: the plan and its dates at a glance, and how much of it is used.
import { useEffect, useState } from 'react';
import { getSupabase } from '../../services/supabaseClient';
import { planNotice } from '../../components/PlanBanner';
import { StatGrid, StatTile } from '../../components/shared/StatTile';
import { moduleName, type PlanUsage } from '../../stores/planStore';
import { formatMoney } from '../../utils/money';
import { billDay, daysText, paidToDay, type MySubscription } from '../../utils/subscription';
import { bytesText, card, CYCLE_TEXT, StatusPill } from '../console/common';

const NEARLY_FULL = 80;
const FULL = 100;

function UsageBar({ label, used, max, text }: { label: string; used: number; max: number; text: string }) {
  const pct = max > 0 ? Math.min(FULL, Math.round((used / max) * FULL)) : FULL;
  const tone = pct >= FULL ? 'bg-red-500' : pct >= NEARLY_FULL ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-app-text">{label}</span>
        <span className="tabular-nums text-app-text-muted">{text}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={FULL}
        className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-app-bg ring-1 ring-inset ring-app-border/60"
      >
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Branches, team and storage used, as bars. */
export function UsageBars({ plan, businessId }: { plan: PlanUsage; businessId: string }) {
  const [storage, setStorage] = useState<{ used_bytes: number; quota_bytes: number | null } | null>(null);
  useEffect(() => {
    let stale = false;
    void getSupabase().rpc('tenant_storage_usage', { p_tenant_id: null, p_business_id: businessId }).then(({ data }) => {
      if (!stale && data) setStorage(data as { used_bytes: number; quota_bytes: number | null });
    });
    return () => { stale = true; };
  }, [businessId]);
  const team = plan.staff_used + plan.staff_pending;
  return (
    <section className={`${card} space-y-4`}>
      <h3 className="text-sm font-semibold">Used</h3>
      <UsageBar label="Branches" used={plan.branches_used} max={plan.max_branches} text={`${plan.branches_used} of ${plan.max_branches}`} />
      <UsageBar
        label={plan.staff_pending > 0 ? `Team (${plan.staff_pending} invited)` : 'Team'}
        used={team}
        max={plan.max_staff}
        text={`${team} of ${plan.max_staff}`}
      />
      {storage?.quota_bytes ? (
        <UsageBar
          label="Storage"
          used={storage.used_bytes}
          max={storage.quota_bytes}
          text={`${bytesText(storage.used_bytes)} of ${bytesText(storage.quota_bytes)}`}
        />
      ) : storage ? (
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <span>Storage</span>
          <span className="tabular-nums text-app-text-muted">{bytesText(storage.used_bytes)}, no limit</span>
        </div>
      ) : null}
    </section>
  );
}

export default function OverviewTab({ plan, sub, logo, businessId, onOpen }: {
  plan: PlanUsage;
  /** The company owner only; others see the plan without its prices. */
  sub: MySubscription | null;
  logo?: string;
  businessId: string;
  onOpen: (tab: 'plan' | 'addons') => void;
}) {
  const notice = planNotice(plan);
  const owner = plan.is_company_owner;
  const ends = plan.status === 'trial' ? plan.trial_ends_at : plan.period_end;
  return (
    <div className="space-y-4">
      <section className={`${card} flex items-center gap-3`}>
        {logo ? <img src={logo} alt="" className="size-11 shrink-0 rounded-xl object-cover ring-1 ring-app-border" referrerPolicy="no-referrer" /> : null}
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{plan.company_name}</p>
          <p className="text-xs text-app-text-muted">
            {plan.plan_name}
            {plan.billing_cycle && plan.status !== 'trial' ? `, ${(CYCLE_TEXT[plan.billing_cycle] ?? '').toLowerCase()}` : ''}
          </p>
        </div>
        <StatusPill status={plan.status} periodEnd={plan.period_end} />
      </section>

      {notice ? (
        <p role="status" className={`text-xs font-semibold ${notice.tone === 'stop' ? 'text-red-600' : 'text-amber-600'}`}>{notice.text}</p>
      ) : null}

      <StatGrid cols={2}>
        <StatTile
          label={plan.status === 'trial' ? 'Trial ends' : 'Paid to'}
          value={ends ? paidToDay(ends) : plan.kind === 'perpetual' ? 'For good' : 'No end date'}
          note={sub?.days_left != null && ends ? `${daysText(sub.days_left)} left` : undefined}
          tone={plan.writable ? 'slate' : 'red'}
          onClick={owner ? () => onOpen('plan') : undefined}
        />
        {sub?.price != null && sub.due_on ? (
          <>
            <StatTile label="Next bill" value={formatMoney(sub.price)} note={`Due ${billDay(sub.due_on)}`} onClick={() => onOpen('plan')} />
            <StatTile label="Auto-renew" value={sub.auto_renew ? 'On' : 'Off'} note={sub.card?.last4 ? `Card ${sub.card.last4}` : 'No card saved'} onClick={() => onOpen('plan')} />
          </>
        ) : null}
        <StatTile label="Add-ons" value={plan.addons.length} note={plan.addons.map(moduleName).join(', ') || 'None'} onClick={owner ? () => onOpen('addons') : undefined} />
      </StatGrid>

      <UsageBars plan={plan} businessId={businessId} />
    </div>
  );
}
