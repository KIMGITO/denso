// Small display helpers shared by the customer list and the customer page.
import {
  CUSTOMER_TYPE_LABELS,
  DELIVERY_FREQUENCY_LABELS,
  PAYMENT_TERMS_LABELS,
  type Customer,
} from '../../types';

const TIER_TONE: Record<string, string> = {
  Gold: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  Silver: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  Bronze: 'bg-orange-500/15 text-orange-700 dark:text-orange-400',
};

export const tierTone = (tier?: string): string => TIER_TONE[tier ?? ''] ?? TIER_TONE.Bronze;

const INITIALS_WORDS = 2;
/** One or more spaces/tabs: splits "Jane  Doe" into words; never matches inside "Jane". https://regex101.com/?regex=%5Cs%2B&testString=Jane%20%20Doe */
const WORD_GAP = /\s+/;

/** "Jane Wanjiru Doe" → "JW"; empty → "?". */
export const initials = (name: string): string =>
  name
    .trim()
    .split(WORD_GAP)
    .slice(0, INITIALS_WORDS)
    .map((w) => w.charAt(0).toUpperCase())
    .join('') || '?';

/** Customer type, payment terms and delivery frequency, in words. */
export const customerGroupLabels = (c: Customer): string[] => [
  CUSTOMER_TYPE_LABELS[c.customerType ?? 'individual'],
  PAYMENT_TERMS_LABELS[c.paymentTerms ?? 'pay_now'],
  DELIVERY_FREQUENCY_LABELS[c.deliveryFrequency ?? 'none'],
];

/** The one card style on the customer page. */
export const CARD = 'rounded-2xl bg-app-card ring-1 ring-app-border p-4';
