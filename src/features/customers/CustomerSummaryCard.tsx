// Who the customer is (read only) and the four things people come here to do.
import React, { useState } from 'react';
import { Award, FileText, MapPin, Phone, Send, Star, Wallet } from 'lucide-react';
import { formatLocation } from '../../../website/src/customerProfile';
import { customerName } from '../../utils/stringUtils';
import type { Customer } from '../../types';
import type { DeliveryZone } from '../../components/DeliveryZonesEditor';
import { CARD, customerGroupLabels, initials, tierTone } from './customerLook';
import type { BalanceSummary, QuickActionState } from './customerSummary';

interface Props {
  customer: Customer;
  balance: BalanceSummary;
  can: QuickActionState;
  pointsOn: boolean;
  zones: DeliveryZone[];
  onMessage: () => void;
  onPay: () => void;
  onInvoice: () => void;
}

const ACTION =
  'min-h-11 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl bg-app-bg ring-1 ring-app-border px-1 py-2 text-[13px] font-medium text-app-text hover:bg-app-border/40 cursor-pointer';
const ACTION_OFF = 'opacity-40 pointer-events-none';
/** Notes longer than about three lines on a phone fold behind "More". */
const NOTES_FOLD_CHARS = 140;

export function CustomerSummaryCard({ customer, balance, can, pointsOn, zones, onMessage, onPay, onInvoice }: Props) {
  const [notesOpen, setNotesOpen] = useState(false);
  const where = formatLocation({
    zoneName: zones.find((z) => z.id === customer.deliveryZoneId)?.name,
    address: customer.deliveryAddress,
    building: customer.deliveryBuilding,
    landmark: customer.deliveryLandmark,
  });
  const notes = customer.description?.trim();

  return (
    <section className={CARD}>
      <div className="flex items-start gap-3">
        <span className={`grid place-items-center size-12 rounded-full shrink-0 text-base font-semibold ${tierTone(customer.tier)}`}>
          {initials(customer.name)}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-base font-semibold text-app-text">{customerName(customer.name)}</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium inline-flex items-center gap-1 ${tierTone(customer.tier)}`}>
              <Award size={12} /> {customer.tier}
            </span>
          </div>
          <p className="text-sm text-app-text-muted">
            {customer.phone || 'No phone saved'}
            {customer.accountNumber ? ` · Acc. ${customer.accountNumber}` : ''}
          </p>
          {where && (
            <p className="flex items-start gap-1 text-sm text-app-text-muted">
              <MapPin size={14} className="mt-0.5 shrink-0" />
              <span className="min-w-0">{where}</span>
            </p>
          )}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {customerGroupLabels(customer).map((label) => (
              <span key={label} className="px-2 py-0.5 rounded-full bg-app-bg text-xs text-app-text-muted">
                {label}
              </span>
            ))}
            {pointsOn && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-xs font-medium text-amber-700 dark:text-amber-400 inline-flex items-center gap-1 tabular-nums">
                <Star size={12} className="fill-current" /> {balance.points} points
              </span>
            )}
          </div>
        </div>
      </div>

      {notes && (
        <div className="mt-3 text-sm text-app-text">
          <p className={notesOpen ? 'whitespace-pre-wrap' : 'line-clamp-3 whitespace-pre-wrap'}>{notes}</p>
          {notes.length > NOTES_FOLD_CHARS && (
            <button type="button" onClick={() => setNotesOpen((v) => !v)} className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400 cursor-pointer">
              {notesOpen ? 'Less' : 'More'}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-4 gap-2 mt-4">
        <a href={can.call ? `tel:${customer.phone}` : undefined} aria-disabled={!can.call} className={`${ACTION} ${can.call ? '' : ACTION_OFF}`}>
          <Phone size={18} /> Call
        </a>
        <button type="button" onClick={onMessage} className={ACTION}>
          <Send size={18} /> Message
        </button>
        <button type="button" onClick={onPay} className={ACTION}>
          <Wallet size={18} /> Pay
        </button>
        <button type="button" onClick={onInvoice} className={ACTION}>
          <FileText size={18} /> Invoice
        </button>
      </div>
    </section>
  );
}

export default CustomerSummaryCard;
