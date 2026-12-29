// src/utils/paymentState.ts
// The colour and words for where a company stands with paying Denso POS, the same on every screen:
// green paid, amber due soon or in the grace days, red unpaid or locked, blue trial, grey closed.

export type PaymentTone = 'green' | 'amber' | 'red' | 'blue' | 'grey';

export interface PaymentStateInput {
  /** fn_tenant_plan status: trial, active, grace, read_only, suspended, awaiting_payment. */
  status: string;
  /** Paid up to; empty when nothing falls due (free, or a licence paid in full). */
  periodEnd?: string | null;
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
  if (!c.periodEnd) return { tone: 'green', label: 'Active' };
  const soon = new Date(c.periodEnd).getTime() - now <= DUE_SOON_DAYS * DAY_MS;
  return soon ? { tone: 'amber', label: 'Due soon' } : { tone: 'green', label: 'Paid' };
}
