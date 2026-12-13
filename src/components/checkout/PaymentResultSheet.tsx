// src/components/checkout/PaymentResultSheet.tsx
// What happened to a payment made on Paystack's page, shown once when the person is back: after
// the page sent them back, or the next time the app opens (payReturn.ts keeps the note). It goes to
// the screen they left, asks the server, and shows paid, not paid, cancelled, still waiting, or
// that it can't check yet. Nothing here decides the result.
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { RefreshCw } from 'lucide-react';
import { getSupabase } from '../../services/supabaseClient';
import { useAuthStore } from '../../stores/authStore';
import { useBusinessStore } from '../../stores/businessStore';
import { usePlanStore } from '../../stores/planStore';
import { useUiStore } from '../../stores/uiStore';
import { checkoutOpen, clearPayNote, readPayNote, startedHere, takeCancelled, type PayNote } from '../../utils/payReturn';
import { coversText } from '../../utils/subscription';
import { FormSheet } from '../shared/FormSheet';
import { Loader } from '../shared/Loader';
import { btnMain, btnQuiet } from '../../features/console/common';
import CheckoutPanel, { WaitingCard } from './CheckoutPanel';
import PayResultCard from './PayResultCard';
import { failedText, unpaidPhase, usePlatformCheckout, type ChargeView } from './usePlatformCheckout';

const BUSINESS_TAB_KEY = 'kkm_business_section';
const UNKNOWN_PAYMENT = 'Unknown payment.';

/** my_platform_attempt (20261231053). */
interface Attempt {
  status: 'pending' | 'paid' | 'failed';
  amount: number;
  channel: 'mpesa' | 'card';
  url: string | null;
  created_at: string;
  expires_at: string;
  failure_reason: string | null;
  charge?: ChargeView | null;
}

type Stage = 'checking' | 'offline' | 'following' | 'paid' | 'failed' | 'cancelled' | 'again';

/** Opens a screen, and on the Business screen one of its tabs. */
function goTo(tab: string, section: string | null) {
  const ui = useUiStore.getState();
  if (ui.activeTab === tab) return;
  try {
    if (section) sessionStorage.setItem(BUSINESS_TAB_KEY, section);
  } catch {
    /* opens on its first tab */
  }
  ui.setActiveTab(tab as Parameters<typeof ui.setActiveTab>[0]);
}

const reloadPlan = () => void usePlanStore.getState().loadPlan(undefined, true).catch(() => {});

/** What was paid for: the dates it covers, or the thank-you line. */
function paidText(charge: ChargeView | null | undefined): string {
  const covers = coversText(charge?.covers_from, charge?.covers_to);
  return covers ? `Covers ${covers}.` : 'Thank you. A receipt is on its way.';
}

function Result({ note, onClose }: { note: PayNote; onClose: () => void }): ReactElement {
  const { run, resume, cancel, checkNow } = usePlatformCheckout(reloadPlan);
  const [pressedCancel] = useState(takeCancelled);
  const [stage, setStage] = useState<Stage>('checking');
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const ask = useCallback(async () => {
    setStage('checking');
    // Asks Paystack. Cancel also asks first: money that arrived still counts.
    const { data } = await getSupabase().functions.invoke('platform-pay', {
      body: { action: pressedCancel ? 'cancel' : 'status', reference: note.reference },
    });
    const { data: row, error } = await getSupabase().rpc('my_platform_attempt', { p_reference: note.reference });
    if (error?.message === UNKNOWN_PAYMENT) {
      clearPayNote(note.reference);
      onClose();
      return;
    }
    const found = row as Attempt | null;
    const said = data as { status?: string; reason?: string | null } | null;
    if (!found || (!said && found.status === 'pending')) {
      setStage('offline');
      return;
    }
    setAttempt(found);
    if (found.status === 'pending') {
      resume({ ...found, reference: note.reference });
      setStage('following');
      return;
    }
    clearPayNote(note.reference);
    const why = said?.reason ?? found.failure_reason;
    setReason(why);
    if (found.status === 'paid') reloadPlan();
    setStage(found.status === 'paid' ? 'paid' : unpaidPhase(why));
  }, [note.reference, onClose, pressedCancel, resume]);

  useEffect(() => {
    void ask();
  }, [ask]);

  /** The charge as it is now, at the ways to pay. */
  const again = async () => {
    const { data } = await getSupabase().rpc('my_platform_attempt', { p_reference: note.reference });
    const charge = (data as Attempt | null)?.charge;
    if (charge?.status !== 'open') {
      onClose();
      return;
    }
    setAttempt(data as Attempt);
    setStage('again');
  };

  const following = stage === 'following';
  const ended = following && (run.phase === 'paid' || run.phase === 'failed' || run.phase === 'cancelled') ? run.phase : null;
  const shown = ended ?? stage;
  const canRetry = attempt?.charge?.status === 'open';

  return (
    <FormSheet
      title="Your payment"
      onClose={onClose}
      footer={shown === 'paid' ? (
        <>
          <button type="button" className={btnQuiet} onClick={() => { goTo('business-management', 'payments'); onClose(); }}>See receipt</button>
          <button type="button" className={btnMain} onClick={onClose}>Done</button>
        </>
      ) : shown === 'failed' || shown === 'cancelled' ? (
        <>
          <button type="button" className={btnQuiet} onClick={onClose}>Close</button>
          {canRetry ? <button type="button" className={btnMain} onClick={() => void again()}>Try again</button> : null}
        </>
      ) : shown === 'offline' ? (
        <button type="button" className={btnMain} onClick={() => void ask()}><RefreshCw size={14} aria-hidden /> Refresh payment</button>
      ) : undefined}
    >
      {shown === 'checking' ? <Loader label="Checking with Paystack…" /> : null}
      {shown === 'offline' ? <PayResultCard kind="offline" text="Check your internet, then refresh." /> : null}
      {shown === 'paid' ? <PayResultCard kind="paid" amount={attempt?.amount} text={paidText(attempt?.charge)} /> : null}
      {shown === 'failed' || shown === 'cancelled' ? (
        <PayResultCard kind={shown} amount={attempt?.amount} text={ended ? run.message : failedText(reason)} />
      ) : null}
      {following && !ended && attempt ? (
        <WaitingCard
          choice={run.choice ?? 'card'}
          phone=""
          amount={attempt.amount}
          url={attempt.url}
          starting={false}
          overdue={run.phase === 'overdue'}
          expiresAt={run.expiresAt}
          message={run.message}
          checking={run.checking}
          cancelling={cancelling}
          onCheck={() => void checkNow()}
          onCancel={() => { setCancelling(true); void cancel().finally(() => setCancelling(false)); }}
        />
      ) : null}
      {shown === 'again' && attempt?.charge ? <CheckoutPanel charge={attempt.charge} onPaid={reloadPlan} /> : null}
    </FormSheet>
  );
}

export default function PaymentResultSheet(): ReactElement | null {
  const userId = useAuthStore((s) => (s.currentUser?.isVerified ? s.currentUser.id : null));
  const businessId = useBusinessStore((s) => s.activeBusinessId ?? null);
  const [note, setNote] = useState<PayNote | null>(null);

  useEffect(() => {
    const look = () => {
      if (!userId || document.visibilityState === 'hidden') return;
      const found = readPayNote(userId, businessId);
      // A checkout on screen that started this payment shows the result itself.
      if (!found || (startedHere(found.reference) && checkoutOpen())) return;
      goTo(found.tab, found.section);
      setNote(found);
    };
    look();
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    return () => {
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('focus', look);
    };
  }, [userId, businessId]);

  const close = useCallback(() => setNote(null), []);
  return note ? <Result key={note.reference} note={note} onClose={close} /> : null;
}
