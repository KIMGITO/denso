// Words and colours the Email screens share.
import type { EmailCategory, EmailStatus } from '../../services/emailAdmin';

export const CATEGORY_LABELS: Record<EmailCategory, string> = {
  account: 'Account and security',
  team: 'Team and invitations',
  billing: 'Subscription',
  orders: 'Website orders',
  sales: 'Sales and documents',
  buying: 'Buying',
  stock: 'Stock',
  payments: 'Payments',
  marketing: 'Customers and offers',
  inbox: 'Inbox replies',
};

/** What each status means, in the order an email moves through them. */
export const STATUS_INFO: Record<EmailStatus, { label: string; tone: string; help: string }> = {
  queued: { label: 'Waiting', tone: 'bg-slate-500/15 text-slate-600 dark:text-slate-300', help: 'Queued. Goes within a minute.' },
  sending: { label: 'Sending', tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', help: 'Being sent now.' },
  sent: { label: 'Accepted', tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', help: 'Accepted by the email service. Not yet delivered.' },
  delayed: { label: 'Delayed', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300', help: "Receiving server hasn't taken it. We keep trying." },
  delivered: { label: 'Delivered', tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', help: "Reached the recipient's mail server." },
  opened: { label: 'Opened', tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', help: 'Opened, as far as the mail app reported.' },
  bounced: { label: 'Bounced', tone: 'bg-red-500/15 text-red-700 dark:text-red-300', help: 'The address rejects mail. Nothing more sent.' },
  complained: { label: 'Marked as spam', tone: 'bg-red-500/15 text-red-700 dark:text-red-300', help: 'Marked as spam. Nothing more is sent.' },
  failed: { label: 'Failed', tone: 'bg-red-500/15 text-red-700 dark:text-red-300', help: 'Not sent after retries. Reason is below.' },
  skipped: { label: 'Not sent', tone: 'bg-slate-500/10 text-app-text-muted', help: 'Not sent on purpose: off, no address, bounced.' },
};

export const EVENT_LABELS: Record<string, string> = {
  queued: 'Queued', skipped: 'Not sent', attempt: 'Tried', accepted: 'Accepted by the email service', retry: 'Will try again',
  failed: 'Gave up', delivered: 'Delivered', delayed: 'Delayed', opened: 'Opened', clicked: 'Link clicked',
  bounced: 'Bounced', complained: 'Marked as spam', requeued: 'Sent again',
};

/** Longest text each part takes (the database checks the same limits). */
const SUBJECT_MAX = 150;
const HEADING_MAX = 120;
const INTRO_MAX = 1500;
const BUTTON_MAX = 40;
const NOTE_MAX = 600;
const ONE_LINE = 1;
const INTRO_ROWS = 5;
const NOTE_ROWS = 2;

/** The editable parts of an email, in the order the editor shows them. */
export const TEXT_FIELDS = [
  { key: 'subject', label: 'Subject', max: SUBJECT_MAX, rows: ONE_LINE },
  { key: 'preheader', label: 'Preview text', max: SUBJECT_MAX, rows: ONE_LINE, hint: 'Shown next to the subject in the inbox.' },
  { key: 'heading', label: 'Heading', max: HEADING_MAX, rows: ONE_LINE },
  { key: 'intro', label: 'Opening', max: INTRO_MAX, rows: INTRO_ROWS, hint: 'Blank line between paragraphs. **Two stars** make bold.' },
  { key: 'buttonLabel', label: 'Button', max: BUTTON_MAX, rows: ONE_LINE, hint: "Shown only when there's somewhere to link." },
  { key: 'note', label: 'Note at the end', max: NOTE_MAX, rows: NOTE_ROWS },
] as const;

export type TextKey = (typeof TEXT_FIELDS)[number]['key'];

/** "3 min ago", "2 Dec, 14:05". */
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;

export function when(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const minutes = Math.round((Date.now() - d.getTime()) / MS_PER_MINUTE);
  if (minutes >= 0 && minutes < 1) return 'just now';
  if (minutes >= 0 && minutes < MINUTES_PER_HOUR) return `${minutes} min ago`;
  return d.toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
}
