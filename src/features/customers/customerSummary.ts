// What the customer page shows at a glance and what the pay sheet allows
// (docs/superpowers/specs/2026-12-05-customer-detail-design.md).
import type { Customer } from '../../types';
import { formatMoney, roundMoney } from '../../utils/money';
import { NO_EMAIL_PLACEHOLDER } from '../../services/customerMerge';

export interface BalanceSummary {
  owes: number;
  wallet: number;
  points: number;
  owesText: string;
  walletText: string;
}

/** Rounds to cents and turns -0 into 0, so a balance never reads "-KSh 0.00". */
const cleanMoney = (n: number | null | undefined): number => roundMoney(n) || 0;

export function balanceSummary(c: Customer): BalanceSummary {
  const owes = cleanMoney(c.debtBalance);
  const wallet = cleanMoney(c.walletBalance);
  return { owes, wallet, points: c.loyaltyPoints || 0, owesText: formatMoney(owes), walletText: formatMoney(wallet) };
}

export interface QuickActionState {
  call: boolean;
  whatsapp: boolean;
  email: boolean;
}

export function quickActionState(c: Customer): QuickActionState {
  const hasPhone = !!c.phone?.trim();
  const email = c.email?.trim() ?? '';
  return { call: hasPhone, whatsapp: hasPhone, email: !!email && email !== NO_EMAIL_PLACEHOLDER };
}

/** The four things the Pay sheet can do. */
export type PayMode = 'pay' | 'topup' | 'use' | 'add';

/** Why the Pay sheet's button is off, or null when the amount can be recorded. */
export function payBlockReason(mode: PayMode, amount: number, owes: number, wallet: number): string | null {
  if (!(amount > 0)) return 'Enter an amount.';
  if (mode === 'pay' && owes <= 0) return 'They owe nothing.';
  if (mode === 'pay' && amount > owes) return 'That is more than they owe.';
  if (mode === 'use' && amount > wallet) return 'The wallet has less than this.';
  return null;
}
