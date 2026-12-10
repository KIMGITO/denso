// The Email screens' calls (migration 20261223001, edge function email-admin).
// businessId null = the platform's own emails (Console, platform admins only). Every call is
// checked again by the database (business.update / communication.view / platform admin).
import { getSupabase } from './supabaseClient';
import { toUuid } from '../utils/idUtils';

export type EmailCategory = 'account' | 'team' | 'billing' | 'orders' | 'sales' | 'buying' | 'stock' | 'payments' | 'marketing' | 'inbox';

export interface EmailTexts {
  subject?: string;
  preheader?: string;
  heading?: string;
  intro?: string;
  buttonLabel?: string;
  note?: string;
}

/** One email kind with this business's (or the platform's) text and automation. */
export interface EmailKindInfo {
  kind: string;
  category: EmailCategory;
  identity: 'platform' | 'business';
  purpose: string;
  label: string;
  description: string;
  trigger: string;
  recipient: string;
  mandatory: boolean;
  defaultOn: boolean;
  attachment: 'none' | 'pdf';
  variables: string[];
  defaultRoles: string[] | null;
  enabled: boolean;
  delayMinutes: number;
  cooldownHours: number;
  roles: string[] | null;
  automationSaved: boolean;
  override: EmailTexts | null;
  updatedAt: string | null;
  sent30: number;
  failed30: number;
}

export type EmailStatus = 'queued' | 'sending' | 'sent' | 'delivered' | 'delayed' | 'opened' | 'bounced' | 'complained' | 'failed' | 'skipped';

export interface EmailEvent {
  at: string;
  event: string;
  detail: string | null;
}

export interface EmailLogRow {
  id: string;
  kind: string;
  kindLabel: string;
  to: string | null;
  toName: string | null;
  subject: string | null;
  status: EmailStatus;
  attempts: number;
  createdAt: string;
  sendAfter: string;
  sentAt: string | null;
  deliveredAt: string | null;
  openedAt: string | null;
  bouncedAt: string | null;
  error: string | null;
  providerId: string | null;
  refType: string | null;
  refId: string | null;
  attachment: { filename: string; bytes: number } | null;
  businessName: string | null;
  reference: string | null;
  canRetry: boolean;
  events: EmailEvent[] | null;
}

export interface EmailSettings {
  senderName?: string | null;
  replyTo?: string | null;
  footerNote?: string | null;
  showLogo?: boolean;
  supportEmail?: string | null;
  downloadAndroid?: string | null;
  downloadWindows?: string | null;
  downloadLinux?: string | null;
  platformName?: string | null;
  shop?: { name?: string; email?: string; phone?: string; logo?: string; color?: string; host?: string; poweredBy?: boolean };
  suppressed?: number;
  queued?: number;
  sentToday?: number;
}

export interface EmailPreview {
  subject?: string;
  preheader?: string;
  html?: string;
  text?: string;
  attachment?: 'none' | 'pdf';
  /** A variable problem in the text being edited. */
  error?: string;
  /** The default words of this email, with their {{variables}}. */
  defaults?: Required<EmailTexts>;
}

/** Rows per page of the log. */
export const LOG_PAGE = 50;

const scope = (businessId: string | null) => (businessId ? toUuid(businessId) : null);

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw error;
  return data as T;
}

/** Every email with words to edit or a switch. Inbox replies are written by staff, so they have neither. */
export const loadEmailKinds = async (businessId: string | null) =>
  (await rpc<EmailKindInfo[]>('email_admin_overview', { p_business_id: scope(businessId) })).filter((k) => k.category !== 'inbox');

export const saveEmailTemplate = (businessId: string | null, kind: string, texts: EmailTexts) =>
  rpc<void>('email_admin_save_template', { p_business_id: scope(businessId), p_kind: kind, p_fields: texts });

/** A draft of the words, saved as they are typed; nothing that is sent changes (20261231025). */
export const saveEmailTemplateDraft = (businessId: string | null, kind: string, texts: EmailTexts) =>
  rpc<void>('email_admin_save_template_draft', { p_business_id: scope(businessId), p_kind: kind, p_fields: texts });

export const loadEmailTemplateDraft = (businessId: string | null, kind: string) =>
  rpc<{ fields: Partial<EmailTexts>; updatedAt: string } | null>('email_admin_get_template_draft', { p_business_id: scope(businessId), p_kind: kind });

export const discardEmailTemplateDraft = (businessId: string | null, kind: string) =>
  rpc<void>('email_admin_discard_template_draft', { p_business_id: scope(businessId), p_kind: kind });

export const resetEmailTemplate = (businessId: string | null, kind: string) =>
  rpc<void>('email_admin_reset_template', { p_business_id: scope(businessId), p_kind: kind });

export const saveEmailAutomation = (
  businessId: string | null, kind: string, a: { enabled: boolean; delayMinutes: number; cooldownHours: number; roles: string[] | null },
) => rpc<void>('email_admin_save_automation', {
  p_business_id: scope(businessId), p_kind: kind, p_enabled: a.enabled,
  p_delay_minutes: a.delayMinutes, p_cooldown_hours: a.cooldownHours, p_roles: a.roles,
});

export const loadEmailLogs = (
  businessId: string | null, f: { search?: string; status?: string; kind?: string; before?: string; limit?: number },
) => rpc<EmailLogRow[]>('email_admin_logs', {
  p_business_id: scope(businessId), p_search: f.search || null, p_status: f.status || null,
  p_kind: f.kind || null, p_before: f.before || null, p_limit: f.limit ?? LOG_PAGE,
});

export const retryEmail = (id: string) => rpc<void>('email_admin_retry', { p_id: id });

export const loadEmailSettings = (businessId: string | null) =>
  rpc<EmailSettings>('email_admin_settings', { p_business_id: scope(businessId) });

export const saveEmailSettings = (businessId: string | null, s: EmailSettings) =>
  rpc<void>('email_admin_save_settings', { p_business_id: scope(businessId), p_settings: s });

/** Renders an email with example values and the real branding (the text may be a draft). */
export async function previewEmail(businessId: string | null, kind: string, texts: EmailTexts, test = false): Promise<EmailPreview & { ok?: boolean; to?: string }> {
  const override = {
    subject: texts.subject, preheader: texts.preheader, heading: texts.heading, intro: texts.intro,
    button_label: texts.buttonLabel, note: texts.note,
  };
  const { data, error } = await getSupabase().functions.invoke('email-admin', {
    body: { action: test ? 'test' : 'preview', businessId: scope(businessId), kind, override },
  });
  if (error) {
    const message = await (error as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json?.()
      .then((d) => d?.error).catch(() => null);
    throw new Error(message || 'The preview could not be loaded.');
  }
  return data as EmailPreview & { ok?: boolean; to?: string };
}

/** Emails a document from its own record (staff_email_document). */
export type EmailDocumentType = 'quote' | 'sales_order' | 'sales_invoice' | 'debt_invoice' | 'credit_note' | 'receipt' | 'purchase_order' | 'statement';

export async function emailDocument(type: EmailDocumentType, id: string, to?: string, message?: string): Promise<{ status: string; to: string; message: string }> {
  return rpc('staff_email_document', { p_type: type, p_id: toUuid(id), p_to: to?.trim() || null, p_message: message?.trim() || null });
}

export const loadMyEmailOptouts = () => rpc<string[]>('my_email_optouts', {});
export const setMyEmailOptout = (kind: string, off: boolean) => rpc<void>('set_my_email_optout', { p_kind: kind, p_off: off });
