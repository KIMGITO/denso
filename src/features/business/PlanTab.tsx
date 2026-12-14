// src/features/business/PlanTab.tsx
// Business > Plan (the company owner): the plan, its dates and next bill line by line, then renew,
// change, auto-renew and cancel. Everything is worked out by the server (my_subscription).
import { useState } from 'react';
import { AlertTriangle, Check, CreditCard } from 'lucide-react';
import CancelSubscriptionSheet from '../../components/plan/CancelSubscriptionSheet';
import PlanChooser from '../../components/plan/PlanChooser';
import { appDialog } from '../../components/AppDialog';
import { FormSheet } from '../../components/shared/FormSheet';
import { InfoFold } from '../../components/shared/InfoFold';
import { Switch } from '../../components/shared/Switch';
import { useNotificationStore } from '../../stores/notificationStore';
import { usePlanStore, type PlanUsage } from '../../stores/planStore';
import { formatMoney } from '../../utils/money';
import { billDay, cardLabel, daysText, paidToDay } from '../../utils/subscription';
import { btnMain, btnQuiet, btnSave, card, CYCLE_TEXT, StatusPill } from '../console/common';
import { BillLines, Figures } from './Figures';
import type { SubscriptionState } from './useSubscription';

const linkBtn = 'shrink-0 whitespace-nowrap text-xs font-semibold underline underline-offset-2 text-app-text-muted hover:text-app-text cursor-pointer disabled:opacity-50';
const TRIES = 4;

export default function PlanTab({ plan, businessId, state, onRenew }: {
  plan: PlanUsage;
  businessId: string;
  state: SubscriptionState;
  onRenew: () => void;
}) {
  const { sub, busy, run, reload } = state;
  const toast = useNotificationStore((s) => s.showToast);
  const modules = usePlanStore((s) => s.modules);
  const row = usePlanStore((s) => s.catalogue).find((p) => p.code === plan.plan);
  const [choosing, setChoosing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const pays = plan.billing_cycle === 'monthly' || plan.billing_cycle === 'annual';
  const price = plan.billing_cycle === 'annual' ? row?.annual_price : row?.monthly_price;
  const included = modules.filter((m) => row?.modules.includes(m.key));
  const ends = plan.status === 'trial' ? plan.trial_ends_at : plan.period_end;

  const due = sub?.due_on ? ` on ${billDay(sub.due_on)}` : '';
  const removeCard = async () => {
    const ok = await appDialog.confirm({
      title: 'Remove this card?',
      message: `Your plan can't renew by itself without a card. The charge${due} will fail and the company locks when the paid time ends. You can link this card again for 30 days.`,
      confirmLabel: 'Remove card',
      destructive: true,
    });
    if (ok && await run('owner_unlink_card', {}, 'Could not remove the card.')) {
      toast('Card removed', 'Link it again or pay with a new card before the due date.', undefined, 'info');
    }
  };
  const relinkCard = async () => {
    if (await run('owner_relink_card', {}, 'Could not link the card.')) toast('Card linked', 'Your plan renews by itself again.', undefined, 'success');
  };

  return (
    <div className="space-y-4">
      <section className={`${card} space-y-4`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold">{plan.plan_name}</h3>
          <StatusPill status={plan.status} periodEnd={plan.period_end} />
        </div>
        <Figures
          rows={[
            ['Pays', pays ? CYCLE_TEXT[plan.billing_cycle ?? ''] : plan.status === 'trial' ? 'Free trial' : CYCLE_TEXT[plan.billing_cycle ?? ''] ?? ''],
            ['Plan price', pays && !sub?.agreed_price && price != null ? formatMoney(Number(price)) : ''],
            [plan.status === 'trial' ? 'Trial ends' : 'Paid to', ends ? paidToDay(ends) : '', true],
            ['Days left', sub?.days_left != null && ends ? daysText(sub.days_left) : ''],
            ['Renewing opens', sub && pays && !sub.renew_open && sub.renew_opens_on ? billDay(sub.renew_opens_on) : ''],
          ]}
        />
        <div className="flex flex-wrap justify-end gap-2">
          {pays ? (
            <button type="button" className={btnSave} disabled={!sub?.renew_open || busy} onClick={onRenew}>Renew</button>
          ) : null}
          {sub?.agreed_price ? null : (
            <button type="button" className={pays ? btnQuiet : btnMain} disabled={!!sub?.scheduled?.paid} onClick={() => setChoosing(true)}>
              {pays ? 'Change plan' : 'Choose a plan'}
            </button>
          )}
        </div>
      </section>

      {sub?.scheduled ? (
        <section className={`${card} flex items-center justify-between gap-3`}>
          <div className="min-w-0 text-[13px]">
            <p className="font-semibold">From {billDay(sub.scheduled.from)}</p>
            <p className="text-app-text-muted">
              {sub.scheduled.plan_name ?? sub.scheduled.plan_code}, {CYCLE_TEXT[sub.scheduled.billing_cycle].toLowerCase()},{' '}
              {sub.scheduled.addons.length === 1 ? '1 add-on' : `${sub.scheduled.addons.length} add-ons`}
              {sub.scheduled.paid ? '. Paid.' : ''}
            </p>
          </div>
          {sub.scheduled.paid ? null : (
            <button type="button" className={linkBtn} disabled={busy} onClick={() => run('owner_undo_change', {}, 'Could not undo it.')}>Undo</button>
          )}
        </section>
      ) : null}

      {sub?.price != null && sub.due_on ? (
        <section className={`${card} space-y-2`}>
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold">Next bill</h3>
            <span className="text-[13px] font-semibold tabular-nums">{billDay(sub.due_on)}</span>
          </div>
          <BillLines lines={sub.lines ?? []} total={Number(sub.price)} />
        </section>
      ) : null}

      {sub?.can_renew ? (
        <section className={`${card} space-y-3`}>
          {sub.renewal_failures > 0 && sub.auto_renew ? (
            <p role="alert" className="flex items-center gap-1.5 text-xs font-semibold text-red-600">
              <AlertTriangle size={14} className="shrink-0" aria-hidden /> Card charge failed, try {sub.renewal_failures} of {TRIES}
            </p>
          ) : null}
          <Switch
            checked={sub.auto_renew}
            disabled={busy || (!sub.card && !sub.auto_renew)}
            onChange={(on) => void run('owner_set_auto_renew', { p_on: on }, 'Could not change auto-renew.')}
            label="Renew automatically"
            description={sub.card ? 'Charges your card on the due date.' : 'Needs a linked card.'}
          />
          {sub.card ? (
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className="flex min-w-0 items-center gap-1.5"><CreditCard size={14} className="shrink-0" aria-hidden /> <span className="truncate">{cardLabel(sub.card)}</span></span>
              <button type="button" className={linkBtn} disabled={busy} onClick={() => void removeCard()}>Remove card</button>
            </div>
          ) : null}
          {!sub.card && !sub.cancelled_at ? (
            <div role="alert" className="space-y-3 rounded-xl bg-amber-500/10 p-3 text-[13px]">
              <p className="flex items-start gap-1.5">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" aria-hidden />
                <span><b>No card linked.</b> Automatic renewal{due} will fail.{sub.renew_open ? '' : ` A new card is connected when you renew${sub.renew_opens_on ? `, from ${billDay(sub.renew_opens_on)}` : ''}.`}</span>
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                {sub.previous_card ? (
                  <button type="button" className={btnMain} disabled={busy} onClick={() => void relinkCard()}>Link {cardLabel(sub.previous_card).split(',')[0]} again</button>
                ) : null}
                <button type="button" className={sub.previous_card ? btnQuiet : btnMain} disabled={busy || !sub.renew_open} onClick={onRenew}>Connect a new card</button>
              </div>
            </div>
          ) : null}
          {sub.card_save_note === 'card_not_reusable' && !sub.card ? (
            <p className="text-xs text-app-text-muted">That card can't renew automatically. Try another.</p>
          ) : null}
          {sub.cancelled_at ? (
            <p className="text-xs font-semibold text-amber-600">Cancelled{sub.paid_to ? `. Works to ${billDay(sub.paid_to)}` : ''}</p>
          ) : (
            <div className="flex justify-end">
              <button type="button" className={linkBtn} disabled={busy} onClick={() => setCancelling(true)}>Cancel subscription</button>
            </div>
          )}
        </section>
      ) : null}

      {included.length > 0 ? (
        <InfoFold title={`Included in ${plan.plan_name} (${included.length})`}>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 text-[13px] text-app-text">
            {included.map((m) => (
              <li key={m.key} className="flex items-center gap-2"><Check size={14} className="shrink-0 text-emerald-500" aria-hidden /> {m.name}</li>
            ))}
          </ul>
        </InfoFold>
      ) : null}

      {cancelling ? (
        <CancelSubscriptionSheet
          tenantId={plan.tenant_id}
          paidUpTo={sub?.paid_to ?? null}
          onClose={() => setCancelling(false)}
          onDone={() => { setCancelling(false); void reload(); }}
        />
      ) : null}
      {choosing ? (
        <FormSheet title="Change plan" onClose={() => setChoosing(false)} wide>
          <PlanChooser
            mode="change"
            businessId={businessId}
            tenantId={plan.tenant_id}
            initialCycle={plan.billing_cycle === 'annual' ? 'annual' : 'monthly'}
            currentPlanCode={plan.kind === 'trial' ? undefined : plan.plan}
            currentAddons={plan.addons}
            onPaid={() => void reload()}
            onSent={() => { setChoosing(false); void reload(); }}
          />
        </FormSheet>
      ) : null}
    </div>
  );
}
