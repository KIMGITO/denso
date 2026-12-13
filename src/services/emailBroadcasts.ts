// Emails people write in Email > Compose (migration 20261231043): an owner or admin to workers of the
// open branch, or the platform (businessId null) to company owners. An email is a subject and pieces,
// never HTML; the server fills each person's {{values}} and builds it. Every call is checked again by
// the database (email.send_workers / platform admin).
import { getSupabase } from './supabaseClient';
import { toUuid } from '../utils/idUtils';
import type { EmailStatus } from './emailAdmin';

export type BroadcastBlock =
  | { t: 'heading'; text: string }
  | { t: 'text'; text: string }
  | { t: 'image'; url: string; alt: string }
  | { t: 'button'; label: string; url: string }
  | { t: 'notice'; text: string };

/** ids: user ids for workers, company ids for owners. */
export type Audience =
  | { mode: 'all' }
  | { mode: 'roles'; roles: string[] }
  | { mode: 'plans'; plans: string[] }
  | { mode: 'status'; status: string[] }
  | { mode: 'people'; ids: string[] };

export type BroadcastStatus = 'draft' | 'template' | 'scheduled' | 'sent' | 'cancelled';

export interface BroadcastRow {
  id: string;
  name: string | null;
  subject: string;
  status: BroadcastStatus;
  sendAt: string | null;
  sentAt: string | null;
  updatedAt: string;
  createdBy: string | null;
  people: number;
  delivered: number;
  opened: number;
  problems: number;
}

export interface Recipient {
  name: string | null;
  email: string | null;
  status: EmailStatus;
  error: string | null;
  sendAfter: string;
  openedAt: string | null;
}

export interface Broadcast {
  id: string;
  name: string | null;
  subject: string;
  blocks: BroadcastBlock[];
  audience: Audience;
  status: BroadcastStatus;
  sendAt: string | null;
  sentAt: string | null;
  createdBy: string | null;
  leftOut: { name: string; reason: string }[];
  recipients: Recipient[];
}

export interface Person {
  id: string;
  name: string;
  email: string | null;
  /** The role, or the company for owners. */
  detail: string;
  values: Record<string, string>;
}

/** Who would get it, who not and why. */
export interface SendCheck {
  already?: boolean;
  willGet: number;
  noEmail: string[];
  off: string[];
  missing: { name: string; value: string }[];
  days: number;
  /** When the first and the last of them go; null when nobody would get it. */
  first: string | null;
  last: string | null;
  problem?: string | null;
}

export interface BroadcastFields {
  name?: string | null;
  subject: string;
  blocks: BroadcastBlock[];
  audience: Audience;
}

/** Same limits as the database (fn_email_broadcast_shape). */
export const MAX_BLOCKS = 30;
export const MAX_SUBJECT = 150;
export const MAX_HEADING = 120;
export const MAX_TEXT = 3000;
export const MAX_LABEL = 40;

/** Same names as shared/email/templates/broadcast.ts and fn_email_broadcast_people. */
export const WORKER_VALUES = [
  { key: 'first_name', label: 'First name' },
  { key: 'last_name', label: 'Last name' },
  { key: 'full_name', label: 'Full name' },
  { key: 'role', label: 'Role' },
  { key: 'branch', label: 'Branch' },
  { key: 'company', label: 'Company' },
  { key: 'phone', label: 'Their phone' },
  { key: 'sender_name', label: 'Your name' },
];
export const OWNER_VALUES = [
  { key: 'first_name', label: 'First name' },
  { key: 'last_name', label: 'Last name' },
  { key: 'full_name', label: 'Full name' },
  { key: 'company', label: 'Company' },
  { key: 'plan', label: 'Plan' },
  { key: 'renewal_date', label: 'Renewal date' },
  { key: 'amount_due', label: 'Amount due' },
  { key: 'days_left', label: 'Days left' },
];

export const forPeople = (n: number): string =>
  n === 0 ? 'Nobody' : n === 1 ? '1 person' : `${n.toLocaleString('en-KE')} people`;

const day = (iso: string): string => new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' });

/** Said before sending when some of them can't go on the day asked for (`from`); null when all can. */
export function waits(c: Pick<SendCheck, 'willGet' | 'first' | 'last'>, from: Date): string | null {
  if (!c.willGet || !c.first || !c.last) return null;
  const [asked, first, last] = [day(from.toISOString()), day(c.first), day(c.last)];
  if (last === asked) return null;
  if (first === asked) return `Only so many emails can go out in a day. The last ones go on ${last}.`;
  return `No more emails can go out that day. These go ${first === last ? `on ${first}` : `from ${first} to ${last}`}.`;
}

// A finished {{value}}: matches "{{role}}" in "Our {{role}}", nothing in "{{role" or "{role}".
// https://regex101.com/?regex=%5C%7B%5C%7B(%5B%5E%7B%7D%5D*)%5C%7D%5C%7D&testString=Our%20%7B%7Brole%7D%7D
const VALUE = /\{\{([^{}]*)\}\}/g;
// Matches "https://x.test/a", not "https://", "http://x.test" or "javascript:alert(1)".
// https://regex101.com/?regex=%5Ehttps%3A%5C%2F%5C%2F%5B%5E%5Cs%2F%5D%2B&testString=https%3A%2F%2Fx.test%2Fa
const HTTPS = /^https:\/\/[^\s/]+/;

// A brace: matches the "{" in "{name", nothing in "name".
// https://regex101.com/?regex=%5B%7B%7D%5D&testString=%7Bname
const BRACE = /[{}]/;

const EMPTY_PIECE = {
  heading: 'A heading is empty. Write in it or remove it.',
  text: 'A text is empty. Write in it or remove it.',
  notice: 'A notice is empty. Write in it or remove it.',
} as const;

function problemIn(b: BroadcastBlock): string | null {
  switch (b.t) {
    case 'image': return HTTPS.test(b.url) ? null : 'Choose a picture or remove it.';
    case 'button':
      if (!b.label.trim()) return 'A button needs words.';
      if (!HTTPS.test(b.url)) return "A button's link must start with https://.";
      return BRACE.test(b.url) ? "A link can't hold a {{value}}." : null;
    default: return b.text.trim() ? null : EMPTY_PIECE[b.t];
  }
}

/** What to fix before it can be sent, each said once. The database checks the same. */
export function problemsIn(subject: string, blocks: BroadcastBlock[], known: string[]): string[] {
  const words = [subject, ...blocks.flatMap((b) => (b.t === 'image' ? [b.alt] : b.t === 'button' ? [b.label] : [b.text]))].join('\n');
  const unknown = [...words.matchAll(VALUE)].map((m) => m[1].trim()).filter((v) => !known.includes(v));
  const rest = words.replace(VALUE, '');
  const found = [
    subject.trim() ? null : 'Write a subject.',
    blocks.length ? null : 'Write something first.',
    ...blocks.map(problemIn),
    ...unknown.map((v) => `We don't know {{${v}}}. Pick a value from the list.`),
    BRACE.test(rest) ? 'A {{value}} is unfinished. Remove it and pick it again.' : null,
  ].filter((x): x is string => !!x);
  return [...new Set(found)];
}

/** The pieces with one moved to another place; a place off either end changes nothing. */
export function moveBlock(blocks: BroadcastBlock[], from: number, to: number): BroadcastBlock[] {
  if (to < 0 || to >= blocks.length || from === to) return blocks;
  const next = [...blocks];
  const [piece] = next.splice(from, 1);
  next.splice(to, 0, piece);
  return next;
}

const scope = (businessId: string | null) => (businessId ? toUuid(businessId) : null);

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw error;
  return data as T;
}

export const loadBroadcasts = (businessId: string | null) =>
  rpc<BroadcastRow[]>('email_broadcast_list', { p_business_id: scope(businessId) });

export const loadBroadcast = (id: string) => rpc<Broadcast>('email_broadcast_get', { p_id: id });

export const loadPeople = (businessId: string | null, audience: Audience) =>
  rpc<Person[]>('email_broadcast_people', { p_business_id: scope(businessId), p_audience: audience });

export const saveBroadcast = (businessId: string | null, id: string | null, fields: BroadcastFields, status: 'draft' | 'template') =>
  rpc<string>('email_broadcast_save', { p_id: id, p_business_id: scope(businessId), p_fields: fields, p_status: status });

/** sendAt: the time it would go, when it isn't now. */
export const checkBroadcast = (id: string, sendAt: string | null) =>
  rpc<SendCheck>('email_broadcast_check', { p_id: id, p_send_at: sendAt });

/** Now, or at sendAt (an ISO time). */
export const sendBroadcast = (id: string, sendAt: string | null) =>
  rpc<SendCheck>('email_broadcast_send', { p_id: id, p_send_at: sendAt });

export const cancelBroadcast = (id: string) => rpc<void>('email_broadcast_cancel', { p_id: id });
export const deleteBroadcast = (id: string) => rpc<void>('email_broadcast_delete', { p_id: id });

export interface ComposedPreview {
  subject?: string;
  html?: string;
  text?: string;
  error?: string;
  ok?: boolean;
  to?: string;
}

/** The email as this person would get it; test sends that to your own address. */
export async function previewBroadcast(
  businessId: string | null, subject: string, blocks: BroadcastBlock[], person: Pick<Person, 'name' | 'values'> | null, test = false,
): Promise<ComposedPreview> {
  const { data, error } = await getSupabase().functions.invoke('email-admin', {
    body: {
      action: test ? 'broadcast_test' : 'broadcast_preview', businessId: scope(businessId),
      subject, blocks, values: person?.values ?? {}, name: person?.name ?? '',
    },
  });
  if (error) {
    const message = await (error as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json?.()
      .then((d) => d?.error).catch(() => null);
    throw new Error(message || 'The preview could not be loaded.');
  }
  return data as ComposedPreview;
}

/** Where the app's uploader puts pictures for emails. */
export const EMAIL_PICTURES = 'email-media';

/** The platform's plans, to choose company owners by. */
export async function loadPlanNames(): Promise<{ code: string; name: string }[]> {
  const { data, error } = await getSupabase().from('plans').select('code, name').order('sort');
  if (error) throw error;
  return (data ?? []) as { code: string; name: string }[];
}
