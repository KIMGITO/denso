// src/components/checkout/usePlatformCheckout.ts
// Paying a platform charge (new company, upgrade, renewal, maintenance) through platform-pay, and
// following the payment. The screen moves when the database says so: the webhook (or the
// payment-sweep every 2 minutes) settles the payment in platform_checkouts, and Realtime sends
// that row here (20261231016). Nothing is polled on a timer. The row is also read once when the
// watch starts, when the screen comes back to the front, and when "I have paid" is tapped (that
// one asks Paystack too). When the server's window for the payment ends (15 min M-Pesa, 30 min
// card) Paystack is asked one last time. Nothing here decides an amount.

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../services/supabaseClient';
import { listenTable } from '../../services/realtimeHub';
import { toUserMessage } from '../../utils/userError';

export type PayChoice = 'mpesa' | 'card' | 'wallet';

export interface ChargeLine {
  label: string;
  amount: number;
}

/** One charge as the server shows it (fn_platform_charge_view, 20261231013 / 20261231016). */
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
  pending: {
    reference: string;
    channel: 'mpesa' | 'card';
    amount: number;
    url: string | null;
    created_at: string;
    expires_at?: string;
  } | null;
}

/** idle -> starting -> waiting -> paid | failed | overdue (window ended, Paystack still says pending). */
export type PayPhase = 'idle' | 'starting' | 'waiting' | 'paid' | 'failed' | 'overdue';

export interface PayRun {
  phase: PayPhase;
  reference: string | null;
  choice: PayChoice | null;
  amount: number | null;
  url: string | null;
  /** When the server stops waiting for this payment (ISO). */
  expiresAt: string | null;
  /** What went wrong (failed), or the server's message while waiting. */
  message: string | null;
  /** "I have paid" is asking Paystack. */
  checking: boolean;
}

/** Used when an older server sends no end time: the same windows as fn_platform_attempt_window. */
const MS_PER_MINUTE = 60_000;
const MPESA_WINDOW_MINUTES = 15;
const CARD_WINDOW_MINUTES = 30;
const FALLBACK_WINDOW_MINUTES: Readonly<Record<'mpesa' | 'card', number>> = { mpesa: MPESA_WINDOW_MINUTES, card: CARD_WINDOW_MINUTES };
/** After the window, give the webhook this long before the last Paystack check. */
const LAST_CHECK_GRACE_MS = 20_000;

const IDLE: PayRun = { phase: 'idle', reference: null, choice: null, amount: null, url: null, expiresAt: null, message: null, checking: false };

const FAILED_TEXT = 'The payment was not completed. Nothing was taken. You can try again.';
const OVERDUE_TEXT = 'The time for this payment is up and we have not seen the money. If you paid, tap "I have paid"; if not, try again.';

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

function windowEnd(createdAt: string, channel: 'mpesa' | 'card', expiresAt?: string | null): string {
  if (expiresAt) return expiresAt;
  return new Date(new Date(createdAt).getTime() + FALLBACK_WINDOW_MINUTES[channel] * MS_PER_MINUTE).toISOString();
}

export function usePlatformCheckout(onPaid: () => void) {
  const [run, setRun] = useState<PayRun>(IDLE);
  const live = useRef(true);
  const paidRef = useRef(onPaid);
  paidRef.current = onPaid;
  const stopListen = useRef<(() => void) | null>(null);
  const deadline = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watching = useRef<string | null>(null);

  const unwatch = useCallback(() => {
    stopListen.current?.();
    stopListen.current = null;
    if (deadline.current) clearTimeout(deadline.current);
    deadline.current = null;
    watching.current = null;
  }, []);

  /** Applies a status the server gave; true when the watch is over. */
  const apply = useCallback((reference: string, status: string | undefined): boolean => {
    if (!live.current || watching.current !== reference) return true;
    if (status === 'paid') {
      unwatch();
      setRun((r) => ({ ...r, phase: 'paid', message: null, checking: false }));
      paidRef.current();
      return true;
    }
    if (status === 'failed') {
      unwatch();
      setRun((r) => ({ ...r, phase: 'failed', message: FAILED_TEXT, checking: false }));
      return true;
    }
    return false;
  }, [unwatch]);

  /** Reads the row once (no Paystack call). */
  const readOnce = useCallback(async (reference: string) => {
    const { data } = await getSupabase().rpc('my_platform_attempt', { p_reference: reference });
    apply(reference, (data as { status?: string } | null)?.status);
  }, [apply]);

  /** Asks Paystack (through platform-pay, which settles it). */
  const askPaystack = useCallback(async (reference: string): Promise<string | undefined> => {
    const { data } = await getSupabase().functions.invoke('platform-pay', { body: { action: 'status', reference } });
    return (data as { status?: string } | null)?.status;
  }, []);

  const watch = useCallback((reference: string, expiresAt: string) => {
    unwatch();
    watching.current = reference;
    stopListen.current = listenTable('platform_checkouts', `reference=eq.${reference}`, (change) => {
      const row = change.new as { status?: string } | null;
      apply(reference, row?.status);
    });
    // The row may have changed before the listener was in place.
    void readOnce(reference);
    const msLeft = new Date(expiresAt).getTime() - Date.now() + LAST_CHECK_GRACE_MS;
    deadline.current = setTimeout(async () => {
      if (watching.current !== reference) return;
      const status = await askPaystack(reference);
      if (apply(reference, status)) return;
      if (live.current && watching.current === reference) {
        setRun((r) => ({ ...r, phase: 'overdue', message: OVERDUE_TEXT }));
      }
    }, Math.max(msLeft, 0));
  }, [apply, askPaystack, readOnce, unwatch]);

  useEffect(() => {
    live.current = true;
    // Back to the front (phone unlocked after the PIN, tab switched back): read the row once.
    const onFront = () => {
      if (document.visibilityState === 'visible' && watching.current) void readOnce(watching.current);
    };
    document.addEventListener('visibilitychange', onFront);
    window.addEventListener('focus', onFront);
    return () => {
      live.current = false;
      document.removeEventListener('visibilitychange', onFront);
      window.removeEventListener('focus', onFront);
      unwatch();
    };
  }, [readOnce, unwatch]);

  /** Carry on following a payment started earlier (the screen was closed or reloaded). */
  const resume = useCallback((pending: NonNullable<ChargeView['pending']>) => {
    const expiresAt = windowEnd(pending.created_at, pending.channel, pending.expires_at);
    setRun({ ...IDLE, phase: 'waiting', reference: pending.reference, choice: pending.channel, amount: pending.amount, url: pending.url, expiresAt });
    watch(pending.reference, expiresAt);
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
    const result = data as { reference: string; amount: number; authorizationUrl: string | null; message: string | null; expiresAt?: string | null };
    const channel = choice === 'mpesa' ? 'mpesa' : 'card';
    const expiresAt = windowEnd(new Date().toISOString(), channel, result.expiresAt);
    setRun({ ...IDLE, phase: 'waiting', reference: result.reference, choice, amount: result.amount, url: result.authorizationUrl, expiresAt, message: result.message });
    if (result.authorizationUrl) window.open(result.authorizationUrl, '_blank', 'noopener');
    watch(result.reference, expiresAt);
  }, [watch]);

  /** "I have paid": ask Paystack now. Works while waiting and after the window ended. */
  const checkNow = useCallback(async () => {
    const reference = run.reference;
    if (!reference) return;
    setRun((r) => ({ ...r, checking: true }));
    if (!watching.current) watching.current = reference;
    const status = await askPaystack(reference);
    if (apply(reference, status)) return;
    if (!live.current) return;
    setRun((r) => ({ ...r, checking: false, message: r.phase === 'overdue' ? OVERDUE_TEXT : 'Not in yet. It shows here the moment it arrives.' }));
  }, [run.reference, apply, askPaystack]);

  /** Stop waiting. Paystack is asked first: money that already arrived still counts. */
  const cancel = useCallback(async (): Promise<boolean> => {
    const reference = run.reference;
    unwatch();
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
  }, [run.reference, unwatch]);

  const reset = useCallback(() => {
    unwatch();
    setRun(IDLE);
  }, [unwatch]);

  return { run, start, resume, cancel, reset, checkNow };
}
