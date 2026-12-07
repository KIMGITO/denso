// Emails one document (quote, order, invoice, credit note, account invoice, purchase order,
// statement) from the server. The PDF is made there from the saved record, so the email and the
// attachment always show the same figures. The address defaults to the customer's or supplier's
// own; the send shows in Email > Logs.
import { useState } from 'react';
import { Mail, RefreshCw } from 'lucide-react';
import { FormSheet } from './shared/FormSheet';
import { TextInput, Field } from './shared/Input';
import { useNotificationStore } from '../stores/notificationStore';
import { toUserMessage } from '../utils/userError';
import { emailDocument, type EmailDocumentType } from '../services/emailAdmin';
import { Loader } from '@/src/components/shared/Loader';

const MESSAGE_MAX = 1000;
const MESSAGE_ROWS = 3;

interface Props {
  type: EmailDocumentType;
  id: string;
  /** What the person sees, e.g. "Quote Q-0012". */
  title: string;
  /** The record's own email, if it has one. */
  defaultTo?: string | null;
  onClose: () => void;
  onSent?: () => void;
}

export function EmailDocumentSheet({ type, id, title, defaultTo, onClose, onSent }: Props) {
  const showToast = useNotificationStore((s) => s.showToast);
  const [to, setTo] = useState(defaultTo ?? '');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    try {
      const r = await emailDocument(type, id, to, message);
      if (r.status === 'skipped') throw new Error(r.message || 'This address does not take emails.');
      showToast('Email', r.message || `Sending to ${r.to}.`, undefined, 'success');
      onSent?.();
      onClose();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'The email could not be queued. Try again.'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet
      title={`Email ${title}`}
      subtitle="The PDF is attached, made from the saved record."
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm ring-1 ring-app-border cursor-pointer">Cancel</button>
          <button
            type="button"
            onClick={send}
            disabled={busy || !to.includes('@')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-600 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader size="inline" px={15} /> : <Mail size={15} />} Send email
          </button>
        </>
      }
    >
      <Field label="Send to">
        <TextInput type="email" inputMode="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@example.com" autoFocus={!defaultTo} />
      </Field>
      <Field label="Message (optional)" hint="Shown above the document in the email.">
        <textarea
          rows={MESSAGE_ROWS}
          maxLength={MESSAGE_MAX}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full bg-app-bg border border-app-border rounded-xl px-3 py-2.5 text-sm text-app-text focus:outline-none focus:ring-1 focus:ring-amber-500"
        />
      </Field>
    </FormSheet>
  );
}

export default EmailDocumentSheet;
