// src/utils/subscription.ts
// The words the plan card shows for a company's subscription (20261231037 my_subscription):
// the next bill, the saved card, and whether a plan choice is booked for the paid-up date or
// paid now as an upgrade. The server decides everything; these only label it.
import { formatMoney } from './money';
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
  auto_renew: boolean;
  card: SavedCard | null;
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

/** One line for the plan card. */
export function describeNextBill(sub: MySubscription): string {
  if (sub.cancelled_at) {
    return sub.paid_up_to ? `Cancelled: you can use it until ${billDay(sub.paid_up_to)}` : 'Cancelled';
  }
  if (sub.total == null || !sub.due_on) return 'No next bill';
  const amount = formatMoney(sub.total);
  return sub.auto_renew
    ? `Next bill ${amount} on ${billDay(sub.due_on)}`
    : `${amount} due on ${billDay(sub.due_on)} (pay by M-Pesa or card)`;
}

export interface PlanPick {
  plan: string;
  cycle: string;
  addons: string[];
  /** Plan plus add-ons, per day (fn_platform_rate's "day"). */
  dayRate: number;
}

/**
 * "schedule": smaller plan, other cycle or fewer add-ons, from the paid-up date (owner_schedule_change).
 * "upgrade": costs more per day on the same cycle, paid now (start_upgrade_checkout).
 * "same": nothing to change.
 */
export function canScheduleChange(now: PlanPick, next: PlanPick): 'schedule' | 'upgrade' | 'same' {
  const sameAddons = [...now.addons].sort().join(',') === [...next.addons].sort().join(',');
  if (now.plan === next.plan && now.cycle === next.cycle && sameAddons) return 'same';
  if (next.cycle !== now.cycle) return 'schedule';
  const dropsAddon = now.addons.some((a) => !next.addons.includes(a));
  const addsAddon = next.addons.some((a) => !now.addons.includes(a));
  if (addsAddon || next.dayRate > now.dayRate) return dropsAddon && next.dayRate <= now.dayRate ? 'schedule' : 'upgrade';
  return 'schedule';
}
