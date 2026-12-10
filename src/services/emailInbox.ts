// The Email > Inbox calls (migration 20261223002). businessId null = the platform's own inbox
// (Console, platform admins). The database checks every call: who reads a mailbox (its roles,
// email.inbox), who answers (email.reply), who changes the roles (business.update).
import { getSupabase } from './supabaseClient';
import { toUuid } from '../utils/idUtils';
import type { EmailStatus } from './emailAdmin';

export type ThreadStatus = 'open' | 'closed' | 'spam';
export type ThreadFilter = 'open' | 'unread' | 'closed' | 'spam' | 'all';

export interface Mailbox {
  mailbox: string;
  label: string;
  description: string;
  /** Null until the platform sets the domain that receives mail. */
  address: string | null;
  roles: string[];
  defaultRoles: string[];
  canRead: boolean;
  canReply: boolean;
  open: number;
  unread: number;
}

export interface InboxOverview {
  domain: string | null;
  canManage: boolean;
  inboxReplies: boolean;
  mailboxes: Mailbox[];
}

export interface ThreadRow {
  id: string;
  mailbox: string;
  subject: string;
  contactEmail: string;
  contactName: string | null;
  customerId: string | null;
  supplierId: string | null;
  status: ThreadStatus;
  count: number;
  lastAt: string;
  preview: string | null;
  lastDirection: 'in' | 'out' | null;
  unread: boolean;
}

export interface MessageFile {
  id: string;
  filename: string;
  contentType: string | null;
  bytes: number | null;
  path: string;
  stored: boolean;
  reason: string | null;
}

export interface ThreadMessage {
  id: string;
  direction: 'in' | 'out';
  fromEmail: string;
  fromName: string | null;
  toEmail: string;
  subject: string;
  text: string | null;
  html: string | null;
  at: string;
  autoReply: boolean;
  sentBy: string | null;
  /** Replies: what the outbox says happened to it. */
  status: EmailStatus | null;
  error: string | null;
  files: MessageFile[];
}

export interface Thread {
  id: string;
  mailbox: string;
  subject: string;
  status: ThreadStatus;
  contactEmail: string;
  contactName: string | null;
  customerId: string | null;
  supplierId: string | null;
  canReply: boolean;
  messages: ThreadMessage[];
}

/** Conversations per page. */
export const THREAD_PAGE = 50;
/** How long a file link works. */
const FILE_LINK_SECONDS = 300;

const scope = (businessId: string | null) => (businessId ? toUuid(businessId) : null);

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw error;
  return data as T;
}

export const loadInboxOverview = (businessId: string | null) =>
  rpc<InboxOverview>('email_inbox_overview', { p_business_id: scope(businessId) });

export const loadUnreadCount = (businessId: string | null) =>
  rpc<number>('email_inbox_unread_count', { p_business_id: scope(businessId) });

export const loadThreads = (
  businessId: string | null, f: { mailbox?: string | null; filter?: ThreadFilter; search?: string; before?: string },
) => rpc<ThreadRow[]>('email_inbox_threads', {
  p_business_id: scope(businessId), p_mailbox: f.mailbox || null, p_filter: f.filter ?? 'open',
  p_search: f.search?.trim() || null, p_before: f.before ?? null, p_limit: THREAD_PAGE,
});

/** Opening a conversation marks it read for you. */
export const openThread = (id: string) => rpc<Thread>('email_inbox_thread', { p_thread_id: id });

export const markUnread = (id: string) => rpc<void>('email_inbox_mark_unread', { p_thread_id: id });

export const setThreadStatus = (id: string, status: ThreadStatus) =>
  rpc<void>('email_inbox_set_status', { p_thread_id: id, p_status: status });

export const sendReply = (id: string, body: string) =>
  rpc<{ id: string; status: string; message: string | null }>('email_inbox_reply', { p_thread_id: id, p_body: body });

export const saveMailboxRoles = (businessId: string, mailbox: string, roles: string[]) =>
  rpc<void>('email_inbox_save_mailbox', { p_business_id: toUuid(businessId), p_mailbox: mailbox, p_roles: roles });

export const saveInboxReplies = (businessId: string, on: boolean) =>
  rpc<void>('email_inbox_save_settings', { p_business_id: toUuid(businessId), p_inbox_replies: on });

/** Domains that receive mail, main first (20261231025). Platform admins only. */
export const loadInboundDomains = () => rpc<string[]>('email_inbox_domains', {});

export const saveInboundDomains = (domains: string[]) => rpc<void>('email_inbox_set_domains', { p_domains: domains });

/** Mail that arrived but could not be filed, and why. */
export interface UnfiledRow {
  id: string;
  from: string;
  to: string[];
  subject: string;
  reason: string;
  receivedAt: string;
}

export async function loadUnfiled(): Promise<UnfiledRow[]> {
  const rows = await rpc<Array<{ id: string; from_address: string; to_addresses: string[]; subject: string; reason: string; received_at: string }>>('email_inbox_unfiled_list', {});
  return rows.map((r) => ({ id: r.id, from: r.from_address, to: r.to_addresses, subject: r.subject, reason: r.reason, receivedAt: r.received_at }));
}

/** A short-lived link to an attachment (the bucket lets only this conversation's readers in). */
export async function fileLink(path: string): Promise<string> {
  const { data, error } = await getSupabase().storage.from('email-inbox').createSignedUrl(path, FILE_LINK_SECONDS);
  if (error || !data?.signedUrl) throw error ?? new Error('The file could not be opened.');
  return data.signedUrl;
}
