// src/components/plan/CancelSubscriptionSheet.tsx
// The owner cancels the subscription (20261231037 owner_cancel_subscription): nothing more is
// charged and nothing is refunded; the company works as now until its paid-up date, then the
// usual grace and read-only days follow. Turning auto-renew back on undoes it.
import { useState } from 'react';
import { FormSheet, dangerBtn, secondaryBtn } from '../shared/FormSheet';
import { Field, TextInput } from '../shared/Input';
import SearchableDropdown from '../SearchableDropdown';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { billDay } from '../../utils/subscription';

const REASONS = [
  { id: 'price', label: 'It costs too much' },
  { id: 'closing', label: 'The business is closing' },
  { id: 'other_app', label: 'Moving to another app' },
  { id: 'missing', label: 'Something I need is missing' },
  { id: 'other', label: 'Another reason' },
];

export default function CancelSubscriptionSheet({ tenantId, paidUpTo, onClose, onDone }: {
  tenantId: string;
  paidUpTo: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useNotificationStore((s) => s.showToast);
  const [reason, setReason] = useState('');
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const text = reason === 'other' ? other.trim() : REASONS.find((r) => r.id === reason)?.label ?? '';

  const cancel = async () => {
    setBusy(true);
    const { error } = await getSupabase().rpc('owner_cancel_subscription', { p_tenant_id: tenantId, p_reason: text });
    setBusy(false);
    if (error) {
      toast('Subscription', toUserMessage(error, 'Could not cancel.'), undefined, 'error');
      return;
    }
    toast('Subscription', 'Cancelled. Nothing more will be charged.', undefined, 'success');
    onDone();
  };

  return (
    <FormSheet
      title="Cancel subscription"
      onClose={onClose}
      footer={(
        <div className="flex gap-2 justify-end">
          <button type="button" className={secondaryBtn} onClick={onClose}>Keep it</button>
          <button type="button" className={dangerBtn} disabled={busy || !text} onClick={cancel}>Cancel subscription</button>
        </div>
      )}
    >
      <div className="space-y-3 text-sm">
        <p className="text-xs text-app-text-muted">
          Nothing more will be charged and nothing is refunded.
          {paidUpTo ? ` You can keep using everything until ${billDay(paidUpTo)}.` : ''} After that the company
          becomes read-only; your records stay safe. You can turn auto-renew back on, or pay, at any time.
        </p>
        <Field label="Why are you cancelling?">
          <SearchableDropdown items={REASONS} selectedValue={reason} onChange={setReason} placeholder="Choose a reason" />
        </Field>
        {reason === 'other' ? (
          <Field label="Tell us more">
            <TextInput value={other} onChange={(e) => setOther(e.target.value)} maxLength={500} placeholder="What made you leave?" />
          </Field>
        ) : null}
      </div>
    </FormSheet>
  );
}
