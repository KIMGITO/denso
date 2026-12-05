// The customer's saved details, read only, with an Edit button that opens the Edit sheet.
import React from 'react';
import { Pencil } from 'lucide-react';
import { secondaryBtn } from '../../components/shared/FormSheet';
import { NO_EMAIL_PLACEHOLDER } from '../../services/customerMerge';
import { CUSTOMER_TYPE_LABELS, DELIVERY_FREQUENCY_LABELS, PAYMENT_TERMS_LABELS, type Customer } from '../../types';
import { CARD } from './customerLook';

interface Props {
  customer: Customer;
  pointsOn: boolean;
  onEdit: () => void;
}

const onOff = (v: boolean | undefined, fallback: boolean) => ((v ?? fallback) ? 'On' : 'Off');

export function DetailsSection({ customer, pointsOn, onEdit }: Props) {
  const email = customer.email && customer.email !== NO_EMAIL_PLACEHOLDER ? customer.email : 'Not saved';
  const rows: [string, string][] = [
    ['Phone', customer.phone || 'Not saved'],
    ['Email', email],
    ['Customer type', CUSTOMER_TYPE_LABELS[customer.customerType ?? 'individual']],
    ['Payment terms', PAYMENT_TERMS_LABELS[customer.paymentTerms ?? 'pay_now']],
    ['Deliveries', DELIVERY_FREQUENCY_LABELS[customer.deliveryFrequency ?? 'none']],
    ['Service messages', onOff(customer.notifyService, true)],
    ['Promotions', onOff(customer.notifyPromotions, false)],
    ['Tier', customer.tier],
    ...(pointsOn ? ([['Points', String(customer.loyaltyPoints || 0)]] as [string, string][]) : []),
  ];

  return (
    <section className={CARD}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-app-text">Details</h3>
        <button type="button" onClick={onEdit} className={`${secondaryBtn} !py-2`}>
          <Pencil size={15} /> Edit
        </button>
      </div>
      <dl className="mt-3 divide-y divide-app-border/60">
        {rows.map(([label, value]) => (
          <div key={label} className="py-2 flex items-baseline justify-between gap-4">
            <dt className="text-sm text-app-text-muted shrink-0">{label}</dt>
            <dd className="text-sm text-app-text text-right min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default DetailsSection;
