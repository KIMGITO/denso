// Ready texts for the Message sheet. Wording kept from the old Message tab.
import type { Customer, Transaction } from '../../../types';
import { formatMoney } from '../../../utils/money';
import { getFirstName } from '../../../utils/stringUtils';

export interface MessageTemplate {
  label: string;
  text: string;
}

const CREDIT_METHODS = new Set(['Credit_Debt', 'Credit']);

/** "What they owe, item by item": the products, delivery and VAT on their unpaid credit sales. */
export function debtBreakdownText(c: Customer, transactions: Transaction[], shopName: string): string {
  const debtTx = transactions.filter((t) => t.customerId === c.id && CREDIT_METHODS.has(t.paymentMethod as string));
  const items = new Map<string, { name: string; qty: number; price: number }>();
  debtTx.forEach((tx) =>
    tx.items.forEach((item) => {
      const now = items.get(item.product.id) ?? { name: item.product.name, qty: 0, price: item.product.price };
      items.set(item.product.id, { ...now, qty: now.qty + item.quantity });
    }),
  );
  const tax = debtTx.reduce((sum, tx) => sum + (tx.tax || 0), 0);
  const delivery = debtTx.reduce((sum, tx) => sum + (tx.isDelivery ? tx.deliveryFee || 0 : 0), 0);
  const itemLines = [...items.values()].map((v) => `• ${v.name} x ${v.qty} (${formatMoney(v.price * v.qty)})\n`).join('');

  return [
    `Hi *${getFirstName(c.name)}*,\n\n`,
    `This is a friendly statement regarding your outstanding balance of *${formatMoney(c.debtBalance || 0)}* at ${shopName}.\n\n`,
    itemLines ? `*Included Products:*\n${itemLines}\n` : '',
    delivery > 0 ? `*Delivery Fees:* ${formatMoney(delivery)}\n` : '',
    tax > 0 ? `*VAT:* ${formatMoney(tax)}\n` : '',
    `\nPlease settle this balance at your earliest convenience. Thank you!`,
  ].join('');
}

export function messageTemplates(c: Customer, shopName: string, pointsOn: boolean, debtBreakdown: string): MessageTemplate[] {
  const first = getFirstName(c.name);
  const owes = c.debtBalance || 0;
  const wallet = c.walletBalance || 0;
  const all: (MessageTemplate | false)[] = [
    owes > 0 && {
      label: 'Payment reminder',
      text: `Hi ${first}, this is a reminder that your balance at ${shopName} is ${formatMoney(owes)}. Please pay when you can. Thank you!`,
    },
    owes > 0 && { label: 'What they owe, item by item', text: debtBreakdown },
    { label: 'Thank you', text: `Hi ${first}, thank you for shopping at ${shopName}. We appreciate you!` },
    pointsOn && { label: 'Points', text: `Hi ${first}, you have ${c.loyaltyPoints || 0} loyalty points at ${shopName}.` },
    wallet > 0 && { label: 'Wallet', text: `Hi ${first}, your wallet balance at ${shopName} is ${formatMoney(wallet)}.` },
  ];
  return all.filter((t): t is MessageTemplate => !!t);
}
