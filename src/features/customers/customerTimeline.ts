// One activity timeline for a customer: sales, debt payments and wallet/ledger movements,
// each movement once (the old History and Ledger tabs showed payments twice).
import type { CustomerLedgerEntry, DebtPayment, Transaction } from '../../types';
import { formatReceiptNumber } from '../../utils/idUtils';

export type TimelineKind = 'sale' | 'payment' | 'wallet';
export type TimelineTone = 'red' | 'green' | 'amber' | 'neutral';
export type TimelineRange = 'all' | '7days' | '30days';

export interface TimelineEvent {
  id: string;
  kind: TimelineKind;
  at: string;
  title: string;
  subtitle?: string;
  amount: number;
  sign: '+' | '-' | '';
  tone: TimelineTone;
  statusLabel?: string;
  sale?: Transaction;
  ref?: string;
}

export interface TimelineInput {
  customerId: string;
  transactions: Transaction[];
  debtPayments: DebtPayment[];
  ledger: CustomerLedgerEntry[];
}

const MS_PER_DAY = 86_400_000;
const WEEK_DAYS = 7;
const MONTH_DAYS = 30;
const RANGE_DAYS: Record<Exclude<TimelineRange, 'all'>, number> = { '7days': WEEK_DAYS, '30days': MONTH_DAYS };
/** A ledger payment this close in time (and same amount) to a debt payment is the same movement. */
const SAME_MOVEMENT_MS = 5_000;

const CREDIT_METHODS = new Set(['Credit_Debt', 'Credit', 'Account']);
const STATUS_BY_METHOD: Record<string, string> = {
  Credit_Debt: 'Unpaid',
  Credit: 'Unpaid',
  Account: 'Unpaid',
  Wallet: 'Paid from wallet',
};

const LEDGER_LOOK: Record<CustomerLedgerEntry['type'], { title: string; tone: TimelineTone; sign: TimelineEvent['sign'] }> = {
  wallet_topup: { title: 'Wallet top-up', tone: 'green', sign: '+' },
  wallet_usage: { title: 'Wallet used', tone: 'amber', sign: '-' },
  debt_creation: { title: 'Debt added', tone: 'red', sign: '+' },
  debt_payment: { title: 'Debt payment', tone: 'green', sign: '-' },
  debt_adjustment: { title: 'Debt changed', tone: 'neutral', sign: '' },
  refund: { title: 'Refund', tone: 'neutral', sign: '+' },
  referral_reward: { title: 'Referral reward', tone: 'green', sign: '+' },
  referral_reversal: { title: 'Referral reward taken back', tone: 'red', sign: '-' },
};

const timeOf = (iso: string | undefined): number => (iso ? Date.parse(iso) : 0);

function saleEvent(tx: Transaction): TimelineEvent {
  const method = (tx.paymentMethod as string) || 'Cash';
  const credit = CREDIT_METHODS.has(method);
  const status = STATUS_BY_METHOD[method] ?? `Paid by ${method}`;
  return {
    id: `sale-${tx.id}`,
    kind: 'sale',
    at: tx.timestamp,
    title: credit ? 'Sale on credit' : 'Sale',
    subtitle: `Receipt ${formatReceiptNumber(tx.id)}`,
    amount: tx.finalTotal,
    sign: '',
    tone: credit ? 'red' : 'neutral',
    statusLabel: status,
    sale: tx,
    ref: tx.id,
  };
}

function paymentEvent(dp: DebtPayment): TimelineEvent {
  return {
    id: `credit-${dp.id}`,
    kind: 'payment',
    at: dp.created_at ?? '',
    title: 'Debt payment',
    subtitle: `By ${dp.paymentMethod || 'Cash'}${dp.recordedBy ? ` · ${dp.recordedBy}` : ''}`,
    amount: dp.amountPaid,
    sign: '-',
    tone: 'green',
    ref: dp.id,
  };
}

function ledgerEvent(entry: CustomerLedgerEntry): TimelineEvent {
  const look = LEDGER_LOOK[entry.type] ?? { title: entry.type, tone: 'neutral' as const, sign: '' as const };
  return {
    id: `ledger-${entry.id}`,
    kind: entry.type === 'debt_payment' ? 'payment' : 'wallet',
    at: entry.created_at ?? '',
    title: look.title,
    subtitle: [entry.note, entry.recordedBy && `by ${entry.recordedBy}`].filter(Boolean).join(' · ') || undefined,
    amount: entry.amount,
    sign: look.sign,
    tone: look.tone,
    ref: entry.refNo,
  };
}

/** True when this ledger row repeats a movement already shown as a sale or a debt payment. */
function isDuplicate(entry: CustomerLedgerEntry, payments: DebtPayment[], saleIds: Set<string>): boolean {
  if (entry.type === 'debt_creation' && entry.transactionId && saleIds.has(entry.transactionId)) return true;
  if (entry.type !== 'debt_payment') return false;
  return payments.some(
    (dp) =>
      dp.id === entry.referenceId ||
      (dp.amountPaid === entry.amount && Math.abs(timeOf(dp.created_at) - timeOf(entry.created_at)) <= SAME_MOVEMENT_MS),
  );
}

export function buildTimeline({ customerId, transactions, debtPayments, ledger }: TimelineInput): TimelineEvent[] {
  const sales = transactions.filter((t) => t.customerId === customerId);
  const payments = [...new Map(debtPayments.filter((dp) => dp.customerId === customerId).map((dp) => [dp.id, dp])).values()];
  const saleIds = new Set(sales.map((s) => s.id));
  const ledgerRows = ledger.filter((e) => !isDuplicate(e, payments, saleIds));
  return [...sales.map(saleEvent), ...payments.map(paymentEvent), ...ledgerRows.map(ledgerEvent)].sort(
    (a, b) => timeOf(b.at) - timeOf(a.at),
  );
}

export function filterTimeline(events: TimelineEvent[], kind: 'all' | TimelineKind, range: TimelineRange, now: Date): TimelineEvent[] {
  const since = range === 'all' ? -Infinity : now.getTime() - RANGE_DAYS[range] * MS_PER_DAY;
  return events.filter((e) => (kind === 'all' || e.kind === kind) && timeOf(e.at) >= since);
}
