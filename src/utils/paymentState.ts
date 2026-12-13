// src/utils/paymentState.ts
// The colour and words for where a company stands with paying Denso, the same on every screen:
// green paid, amber due soon or in the grace days, red unpaid or locked, blue trial, grey closed.

export type PaymentTone = 'green' | 'amber' | 'red' | 'blue' | 'grey';

export interface PaymentStateInput {
  /** fn_tenant_plan status: trial, active, grace, read_only, suspended, awaiting_payment. */
  status: string;
  periodEnd?: string | null;
  /** monthly, annual, one_time, manual (free), trial. Only the first two fall due. */
  cycle?: string | null;
  /** Deleted by us and waiting to be purged. */
  archived?: boolean;
}

const DUE_SOON_DAYS = 7;
const DAY_MS = 86_400_000;

const FIXED: Readonly<Record<string, { tone: PaymentTone; label: string }>> = {
  trial: { tone: 'blue', label: 'Trial' },
  grace: { tone: 'amber', label: 'Unpaid (grace)' },
  awaiting_payment: { tone: 'red', label: 'Awaiting payment' },
  read_only: { tone: 'red', label: 'Read-only' },
  suspended: { tone: 'grey', label: 'Suspended' },
};

export function paymentState(c: PaymentStateInput, now: number = Date.now()): { tone: PaymentTone; label: string } {
  if (c.archived) return { tone: 'grey', label: 'Deleted' };
  if (c.status !== 'active') return FIXED[c.status] ?? { tone: 'grey', label: c.status };
  if (c.cycle === 'manual') return { tone: 'green', label: 'Free' };
  const fallsDue = c.cycle === 'monthly' || c.cycle === 'annual';
  if (fallsDue && c.periodEnd && new Date(c.periodEnd).getTime() - now <= DUE_SOON_DAYS * DAY_MS) {
    return { tone: 'amber', label: 'Due soon' };
  }
  return { tone: 'green', label: 'Paid' };
}
