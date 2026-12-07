// src/components/checkout/PaymentProblemSheet.tsx
// "Problem with a payment?": the customer says what went wrong (and may paste the M-Pesa
// message). It is kept (platform_payment_problems) and emailed to every platform admin with the
// payment's reference, amount and status, and the customer gets a copy (20261231013).
// There is no box for typing a payment code: the reference comes from the payment itself.

import { useState } from 'react';
import { CheckCircle2, Mail } from 'lucide-react';
import { FormSheet, primaryBtn } from '../shared/FormSheet';
import { Field, TextArea } from '../shared/Input';
import { getSupabase } from '../../services/supabaseClient';
import { toUserMessage } from '../../utils/userError';

const MESSAGE_MAX = 2000;
const SMS_MAX = 1000;
/** The server refuses shorter messages too. */
const MESSAGE_MIN = 5;

export default function PaymentProblemSheet({ reference, onClose }: {
  /** The payment this is about, when there is one. */
  reference: string | null;
  onClose: () => void;
}) {
  const [message, setMessage] = useState('');
  const [sms, setSms] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const send = async () => {
    setError('');
    if (message.trim().length < MESSAGE_MIN) {
      setError('Tell us what went wrong.');
      return;
    }
    setBusy(true);
    const { error: e } = await getSupabase().rpc('report_payment_problem', {
      p_message: message.trim(),
      p_reference: reference,
      p_mpesa_text: sms.trim() || null,
    });
    setBusy(false);
    if (e) {
      setError(toUserMessage(e, 'Could not send it. Check your connection and try again.'));
      return;
    }
    setSent(true);
  };

  if (sent) {
    return (
      <FormSheet title="Problem with a payment?" onClose={onClose}>
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <CheckCircle2 size={36} className="text-emerald-500" aria-hidden />
          <p className="text-sm font-semibold text-app-text">Sent. We have it.</p>
          <p className="text-xs text-app-text-muted max-w-xs">
            We emailed you a copy and will answer by email. If money left your account and the payment does not show, we sort it out from the payment record.
          </p>
          <button type="button" className={primaryBtn} onClick={onClose}>Done</button>
        </div>
      </FormSheet>
    );
  }

  return (
    <FormSheet
      title="Problem with a payment?"
      subtitle="We answer by email"
      onClose={onClose}
      footer={
        <button type="button" className={`${primaryBtn} w-full inline-flex items-center justify-center gap-1.5`} disabled={busy} onClick={send}>
          <Mail size={14} aria-hidden /> {busy ? 'Sending...' : 'Send to us'}
        </button>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        {reference ? (
          <p className="rounded-xl bg-app-bg px-3 py-2 text-xs text-app-text-muted">
            About payment <span className="font-mono font-semibold text-app-text">{reference}</span>. We see its amount and status ourselves.
          </p>
        ) : null}
        <Field label="What went wrong?" error={error || undefined}>
          <TextArea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={MESSAGE_MAX}
            placeholder="e.g. I entered my PIN and money left my M-Pesa, but the app still says waiting."
          />
        </Field>
        <Field label="M-Pesa message (optional)" hint="Paste the SMS from M-Pesa if you have it. It helps us find the money.">
          <TextArea value={sms} onChange={(e) => setSms(e.target.value)} maxLength={SMS_MAX} rows={2} />
        </Field>
      </div>
    </FormSheet>
  );
}
