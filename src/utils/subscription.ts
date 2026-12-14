// src/utils/subscription.ts
// What the Business screen shows about a company's subscription (my_subscription, owner_payments):
// dates, the saved card, add-ons and payments. The server decides everything; these only label it.
import { fromDateKey } from './timeFormat';

export interface SavedCard {
  brand: string | null;
  last4: string | null;
  exp_month: number | null;
  exp_year: number | null;
}

export interface ScheduledChange {
  plan_code: string;
  plan_name?: string | null;
  billing_cycle: 'monthly' | 'annual';
  addons: string[];
  /** The day it starts. */
  from: string;
  /** Already paid for (renewed early): it can't be changed until it starts. */
  paid: boolean;
}

export interface BillLine {
  label: string;
  amount: number;
}

/** One add-on the company has, and its last day. */
export interface OwnedAddon {
  key: string;
  name: string;
  price: number | null;
  /** Stops after `until`; otherwise it renews with the plan. */
  stops: boolean;
  until: string | null;
}

/** One payment as owner_payments lists it (20261231042). */
export interface PaymentRecord {
  id: string;
  number: string;
  paid_on: string;
  title: string;
  kind: string;
  amount: number;
  fee: number;
  total: number;
  lines: BillLine[];
  /** False for old renewals: their add-ons were not kept. */
  addons_recorded: boolean;
  period_from: string | null;
  period_to: string | null;
  method: string;
  reference: string | null;
  received_by: string | null;
  status: 'paid' | 'waiting' | 'void';
  void_reason: string | null;
}

/** What my_subscription returns. The next-bill fields are missing when there is no next bill. */
export interface MySubscription {
  due_on?: string;
  plan_code?: string;
  plan_name?: string | null;
  billing_cycle?: string;
  addons?: string[];
  price?: number;
  card_fee?: number;
  total?: number;
  plan_code_now: string;
  billing_cycle_now: string;
  paid_up_to: string | null;
  /** Last day paid for; the next bill falls due the day after. */
  paid_to: string | null;
  days_left: number | null;
  /** First day renewing is open; renew_open says whether it is. */
  renew_opens_on: string | null;
  renew_open: boolean;
  /** The next bill, line by line. */
  lines?: BillLine[];
  addon_list: OwnedAddon[];
  auto_renew: boolean;
  card: SavedCard | null;
  /** Removed in the last 30 days and can be linked again (20261231057). */
  previous_card?: SavedCard | null;
  scheduled: ScheduledChange | null;
  cancelled_at: string | null;
  renewal_failures: number;
  card_save_note: string | null;
  agreed_price: boolean;
  can_renew: boolean;
}

const YEAR_DIGITS = 2;
const MONTH_DIGITS = 2;
// A plain date, no time. Matches "2027-01-12"; rejects "2027-01-12T00:00:00Z".
// https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24&testString=2027-01-12
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** "12 Jan 2027" from "2027-01-12" or a timestamp (Nairobi date). */
export function billDay(value: string): string {
  const date = DATE_KEY.test(value) ? fromDateKey(value) : new Date(value);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' });
}

/** "Visa ending 4242, expires 08/28". */
export function cardLabel(card: SavedCard): string {
  const brand = (card.brand ?? '').trim();
  const name = brand ? brand.charAt(0).toUpperCase() + brand.slice(1).toLowerCase() : 'Card';
  const month = String(card.exp_month ?? '').padStart(MONTH_DIGITS, '0');
  const year = String(card.exp_year ?? '').slice(-YEAR_DIGITS);
  return `${name} ending ${card.last4 ?? '????'}${month && year ? `, expires ${month}/${year}` : ''}`;
}

/** The last paid day, from the moment the paid time ends (midnight): 1 Jan 00:00 gives "31 Dec 2026". */
export function paidToDay(periodEnd: string): string {
  return billDay(new Date(new Date(periodEnd).getTime() - 1).toISOString());
}

/** "13 Dec 2026 to 12 Jan 2027"; empty when the payment covers no dates. */
export function coversText(from: string | null | undefined, to: string | null | undefined): string {
  return from && to ? `${billDay(from)} to ${billDay(to)}` : '';
}

/** "1 day", "19 days". */
export const daysText = (n: number): string => `${n} ${n === 1 ? 'day' : 'days'}`;
