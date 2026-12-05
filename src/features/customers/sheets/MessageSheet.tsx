// Pick a ready text (or type one) and send it by WhatsApp or email.
import React, { useMemo, useState } from 'react';
import { Mail, Send } from 'lucide-react';
import { FormSheet } from '../../../components/shared/FormSheet';
import { TextArea } from '../../../components/shared/Input';
import { useAppStore } from '../../../stores/appStore';
import { usePointsEnabled } from '../../../services/loyalty/pointValue';
import { ReceiptShareService } from '../../../services/receipt/ReceiptShareService';
import type { Customer } from '../../../types';
import { quickActionState } from '../customerSummary';
import { debtBreakdownText, messageTemplates } from './messageTemplates';

interface Props {
  customer: Customer;
  shopName: string;
  onClose: () => void;
}

export function MessageSheet({ customer, shopName, onClose }: Props) {
  const { transactions, activeBusinessId } = useAppStore();
  const pointsOn = usePointsEnabled(activeBusinessId);
  const [text, setText] = useState('');
  const can = quickActionState(customer);
  const templates = useMemo(
    () => messageTemplates(customer, shopName, pointsOn, debtBreakdownText(customer, transactions, shopName)),
    [customer, shopName, pointsOn, transactions],
  );
  const empty = !text.trim();

  return (
    <FormSheet
      title={`Message ${customer.name}`}
      onClose={onClose}
      footer={
        <div className="w-full grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={empty || !can.whatsapp}
            onClick={() => ReceiptShareService.shareTextViaWhatsApp(customer.phone, text)}
            className="h-11 bg-[#25D366] text-white hover:bg-[#20ba59] font-semibold rounded-xl text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Send size={16} /> WhatsApp
          </button>
          <button
            type="button"
            disabled={empty || !can.email}
            onClick={() => ReceiptShareService.shareTextViaEmail(customer.email, `Your account at ${shopName}`, text)}
            className="h-11 bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold rounded-xl text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Mail size={16} /> Email
          </button>
          {(!can.whatsapp || !can.email) && (
            <p className="col-span-2 text-xs text-app-text-muted">
              {can.whatsapp ? 'No email saved for this customer.' : 'No phone saved for this customer.'}
            </p>
          )}
        </div>
      }
    >
      <div className="flex flex-wrap gap-2">
        {templates.map((t) => (
          <button
            key={t.label}
            type="button"
            onClick={() => setText(t.text)}
            className="rounded-full px-3 py-2 bg-app-bg ring-1 ring-app-border hover:ring-amber-500/50 text-sm font-medium text-app-text cursor-pointer"
          >
            {t.label}
          </button>
        ))}
      </div>
      <TextArea rows={6} value={text} onChange={(e) => setText(e.target.value)} aria-label="Message" placeholder="Pick one above or type a message" />
    </FormSheet>
  );
}

export default MessageSheet;
