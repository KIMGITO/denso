// src/components/plan/SubscriptionSection.tsx
// The owner's subscription on the plan card (20261231037 my_subscription): the next bill with
// the card fee, auto-renew, the saved card, a booked smaller plan (with Undo) and Cancel. The
// server prices and decides everything; this only shows it and sends the owner's choices.
import { useCallback, useEffect, useState } from 'react';
import { CreditCard, CalendarClock, AlertTriangle } from 'lucide-react';
import { Switch } from '../shared/Switch';
import { Loader } from '../shared/Loader';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { billDay, cardLabel, describeNextBill, type MySubscription } from '../../utils/subscription';
import { functionError } from '../checkout/usePlatformCheckout';
import CancelSubscriptionSheet from './CancelSubscriptionSheet';

const linkBtn = 'text-[11px] font-semibold underline underline-offset-2 text-app-text-muted hover:text-app-text cursor-pointer disabled:opacity-50';

export default function SubscriptionSection({ tenantId, onPay, reloadKey = 0 }: {
  tenantId: string;
  /** Opens the Pay sheet (pay by M-Pesa or card, and save a card there). */
  onPay: () => void;
  /** Bump to reload after a payment or a plan change. */
  reloadKey?: number;
}) {
  const toast = useNotificationStore((s) => s.showToast);
  const [sub, setSub] = useState<MySubscription | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await getSupabase().rpc('my_subscription', { p_tenant_id: tenantId });
    if (error) {
      toast('Subscription', toUserMessage(error, 'Could not load your subscription.'), undefined, 'error');
      return;
    }
    setSub(data as MySubscription);
  }, [tenantId, toast]);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const call = async (fn: string, args: Record<string, unknown>, fail: string) => {
    setBusy(true);
    const { data, error } = await getSupabase().rpc(fn, { p_tenant_id: tenantId, ...args });
    setBusy(false);
    if (error) {
      toast('Subscription', toUserMessage(error, fail), undefined, 'error');
      return;
    }
    if (data && typeof data === 'object') setSub(data as MySubscription);
    else void load();
  };

  const removeCard = async () => {
    setBusy(true);
    const { error } = await getSupabase().functions.invoke('platform-pay', { body: { action: 'remove_card', tenantId } });
    setBusy(false);
    if (error) {
      toast('Subscription', await functionError(error), undefined, 'error');
      return;
    }
    toast('Subscription', 'Card removed. Auto-renew is off.', undefined, 'success');
    void load();
  };

  if (!sub) return <Loader size="inline" label="Loading your subscription…" />;
  if (!sub.can_renew) return null;

  return (
    <section className="rounded-2xl ring-1 ring-app-border bg-app-bg/40 p-3 flex flex-col gap-2.5 text-xs" aria-busy={busy}>
      <p className="font-semibold text-app-text flex items-center gap-1.5">
        <CalendarClock size={13} aria-hidden /> {describeNextBill(sub)}
      </p>
      {sub.total != null && sub.card_fee != null && sub.card_fee > 0 ? (
        <p className="text-[11px] text-app-text-muted -mt-1.5">Includes the add-ons and the card fee. Paying by M-Pesa has its own fee.</p>
      ) : null}

      {sub.renewal_failures > 0 && sub.auto_renew ? (
        <p role="alert" className="flex items-start gap-1.5 text-[11px] font-semibold text-red-600">
          <AlertTriangle size={13} className="shrink-0 mt-px" aria-hidden />
          The last card charge failed ({sub.renewal_failures} of 4 tries). Pay now to keep full access.
        </p>
      ) : null}

      <Switch
        checked={sub.auto_renew}
        disabled={busy || (!sub.card && !sub.auto_renew)}
        onChange={(on) => call('owner_set_auto_renew', { p_on: on }, 'Could not change auto-renew.')}
        label="Renew automatically"
        description={sub.card ? 'Charges the saved card on the paid-up date, after an email.' : 'Add a card first: pay once by card and tick "Renew automatically with this card".'}
      />

      {sub.card ? (
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-app-text"><CreditCard size={13} aria-hidden /> {cardLabel(sub.card)}</span>
          <button type="button" className={linkBtn} disabled={busy} onClick={removeCard}>Remove card</button>
        </div>
      ) : null}
      {sub.card_save_note === 'card_not_reusable' && !sub.card ? (
        <p className="text-[11px] text-app-text-muted">That card can't be saved for automatic renewal. Try another card, or pay by M-Pesa when reminded.</p>
      ) : null}

      {sub.scheduled ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-app-text">
            From {sub.due_on ? billDay(sub.due_on) : 'your paid-up date'}: {sub.scheduled.plan_name ?? sub.scheduled.plan_code},{' '}
            {sub.scheduled.billing_cycle === 'annual' ? 'yearly' : 'monthly'}
            {sub.scheduled.addons.length ? `, ${sub.scheduled.addons.length} add-on${sub.scheduled.addons.length === 1 ? '' : 's'}` : ', no add-ons'}
          </span>
          <button type="button" className={linkBtn} disabled={busy} onClick={() => call('owner_undo_change', {}, 'Could not undo the change.')}>Undo</button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 pt-0.5">
        <button type="button" onClick={onPay} className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
          Pay now
        </button>
        {sub.cancelled_at ? null : (
          <button type="button" className={linkBtn} disabled={busy} onClick={() => setCancelling(true)}>Cancel subscription</button>
        )}
      </div>

      {cancelling ? (
        <CancelSubscriptionSheet
          tenantId={tenantId}
          paidUpTo={sub.paid_up_to}
          onClose={() => setCancelling(false)}
          onDone={() => {
            setCancelling(false);
            void load();
          }}
        />
      ) : null}
    </section>
  );
}
