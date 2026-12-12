// src/features/business/useSubscription.ts
// The company's subscription (my_subscription) for the Business screen's tabs, and the owner's
// choices about it. Only the company owner can read it; the database checks.
import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { usePlanStore } from '../../stores/planStore';
import { toUserMessage } from '../../utils/userError';
import type { MySubscription } from '../../utils/subscription';

export interface SubscriptionState {
  sub: MySubscription | null;
  failed: boolean;
  busy: boolean;
  /** Reload after a payment or change (the plan copy too, so screens unlock at once). */
  reload: () => Promise<void>;
  /** Calls an owner function; true when it worked. */
  run: (fn: string, args: Record<string, unknown>, fail: string) => Promise<boolean>;
}

export function useSubscription(tenantId: string | null): SubscriptionState {
  const toast = useNotificationStore((s) => s.showToast);
  const [sub, setSub] = useState<MySubscription | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!tenantId) return;
    const { data, error } = await getSupabase().rpc('my_subscription', { p_tenant_id: tenantId });
    setFailed(!!error);
    if (!error) setSub(data as MySubscription);
  }, [tenantId]);

  useEffect(() => {
    setSub(null);
    void load();
  }, [load]);

  const reload = useCallback(async () => {
    await Promise.all([load(), usePlanStore.getState().loadPlan(undefined, true).catch(() => null)]);
  }, [load]);

  const run = useCallback(async (fn: string, args: Record<string, unknown>, fail: string) => {
    setBusy(true);
    const { error } = await getSupabase().rpc(fn, { p_tenant_id: tenantId, ...args });
    if (error) toast('Subscription', toUserMessage(error, fail), undefined, 'error');
    else await load();
    setBusy(false);
    return !error;
  }, [tenantId, toast, load]);

  return { sub, failed, busy, reload, run };
}
