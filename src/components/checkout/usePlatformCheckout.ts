// src/components/checkout/usePlatformCheckout.ts
// Paying a platform charge (sign-up, upgrade, renewal, maintenance) through platform-pay, and
// watching for the money. The webhook settles the payment in the database; this reads one row
// (my_platform_attempt) every 2 seconds for the first 2 minutes, then every 5, and asks Paystack
// directly every 15 seconds in case a webhook goes missing. Nothing here decides an amount: the
// server works out what the charge costs.

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../services/supabaseClient';
import { toUserMessage } from '../../utils/userError';

export type PayChoice = 'mpesa' | 'card' | 'wallet';

export interface ChargeLine {
  label: string;
  amount: number;
}

/** One charge as the server shows it (fn_platform_charge_view, 20261231013). */
export interface ChargeView {
  id: string;
  kind: 'subscription' | 'addon' | 'maintenance' | 'signup' | 'upgrade';
  plan_code: string | null;
  billing_cycle: 'monthly' | 'annual' | null;
  units: number | null;
  module_key: string | null;
  addons: string[];
  days: number | null;
  lines: ChargeLine[];
  price: number;
  note: string | null;
  status: 'open' | 'paid' | 'approved' | 'cancelled';
  paid: number;
  remaining: number;
  quotes: Record<'mpesa' | 'card', { fee: number; total: number }> | null;
  pending: { reference: string; channel: 'mpesa' | 'card'; amount: number; url: string | null; created_at: string } | null;
}

export type PayPhase = 'idle' | 'starting' | 'waiting' | 'paid' | 'failed';

export interface PayRun {
  phase: PayPhase;
  reference: string | null;
  choice: PayChoice | null;
  amount: number | null;
  url: string | null;
  /** What went wrong (failed), or the server's message. */
  message: string | null;
}

const FAST_POLL_MS = 2000;
const SLOW_POLL_MS = 5000;
const MS_PER_MINUTE = 60_000;
const FAST_FOR_MINUTES = 2;
const FAST_FOR_MS = FAST_FOR_MINUTES * MS_PER_MINUTE;
const ASK_PAYSTACK_EVERY_MS = 15_000;
/** After this the screen stops waiting (the server keeps the attempt for 20 minutes). */
const GIVE_UP_MINUTES = 6;
const GIVE_UP_MS = GIVE_UP_MINUTES * MS_PER_MINUTE;

const IDLE: PayRun = { phase: 'idle', reference: null, choice: null, amount: null, url: null, message: null };

/** The message the server sent with a failed edge function call. */
export async function functionError(error: unknown): Promise<string> {
  const response = (error as { context?: Response } | null)?.context;
  if (response && typeof response.json === 'function') {
    const body = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
    const text = body?.error ?? body?.message;
    if (text) return text;
  }
  return toUserMessage(error, 'That did not work. Please try again.');
}

export function usePlatformCheckout(onPaid: () => void) {
  const [run, setRun] = useState<PayRun>(IDLE);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startedAt = useRef(0);
  const lastAsked = useRef(0);
  const live = useRef(true);
  const paidRef = useRef(onPaid);
  paidRef.current = onPaid;

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      stop();
    };
  }, [stop]);

  const watch = useCallback((reference: string) => {
    stop();
    const tick = async () => {
      if (!live.current) return;
      const elapsed = Date.now() - startedAt.current;
      let status: string | undefined;
      if (Date.now() - lastAsked.current >= ASK_PAYSTACK_EVERY_MS) {
        lastAsked.current = Date.now();
        const { data } = await getSupabase().functions.invoke('platform-pay', { body: { action: 'status', reference } });
        status = (data as { status?: string } | null)?.status;
      } else {
        const { data } = await getSupabase().rpc('my_platform_attempt', { p_reference: reference });
        status = (data as { status?: string } | null)?.status;
      }
      if (!live.current) return;
      if (status === 'paid') {
        setRun((r) => ({ ...r, phase: 'paid', message: null }));
        paidRef.current();
        return;
      }
      if (status === 'failed') {
        setRun((r) => ({ ...r, phase: 'failed', message: 'The payment was not completed. Nothing was taken. You can try again.' }));
        return;
      }
      if (elapsed > GIVE_UP_MS) {
        setRun((r) => ({ ...r, phase: 'failed', message: 'We have not seen the money yet. If you paid, it will still show up here; if not, try again.' }));
        return;
      }
      timer.current = setTimeout(tick, elapsed < FAST_FOR_MS ? FAST_POLL_MS : SLOW_POLL_MS);
    };
    timer.current = setTimeout(tick, FAST_POLL_MS);
  }, [stop]);

  /** Carry on waiting for a payment started earlier (the screen was closed or reloaded). */
  const resume = useCallback((pending: NonNullable<ChargeView['pending']>) => {
    startedAt.current = new Date(pending.created_at).getTime();
    lastAsked.current = 0;
    setRun({ phase: 'waiting', reference: pending.reference, choice: pending.channel, amount: pending.amount, url: pending.url, message: null });
    watch(pending.reference);
  }, [watch]);

  const start = useCallback(async (chargeId: string, choice: PayChoice, phone: string) => {
    setRun({ ...IDLE, phase: 'starting', choice });
    const { data, error } = await getSupabase().functions.invoke('platform-pay', {
      body: { action: 'start', chargeId, channel: choice, phone, returnUrl: window.location.href },
    });
    if (!live.current) return;
    if (error) {
      setRun({ ...IDLE, phase: 'failed', choice, message: await functionError(error) });
      return;
    }
    const result = data as { reference: string; amount: number; authorizationUrl: string | null; message: string | null };
    startedAt.current = Date.now();
    lastAsked.current = Date.now();
    setRun({ phase: 'waiting', reference: result.reference, choice, amount: result.amount, url: result.authorizationUrl, message: result.message });
    if (result.authorizationUrl) window.open(result.authorizationUrl, '_blank', 'noopener');
    watch(result.reference);
  }, [watch]);

  /** Stop waiting. Paystack is asked first: money that already arrived still counts. */
  const cancel = useCallback(async (): Promise<boolean> => {
    stop();
    const reference = run.reference;
    if (!reference) {
      setRun(IDLE);
      return true;
    }
    const { data } = await getSupabase().functions.invoke('platform-pay', { body: { action: 'cancel', reference } });
    const status = (data as { status?: string } | null)?.status;
    if (status === 'paid') {
      setRun((r) => ({ ...r, phase: 'paid' }));
      paidRef.current();
      return false;
    }
    setRun(IDLE);
    return true;
  }, [run.reference, stop]);

  const reset = useCallback(() => {
    stop();
    setRun(IDLE);
  }, [stop]);

  return { run, start, resume, cancel, reset };
}
