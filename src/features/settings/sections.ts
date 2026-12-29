// src/features/settings/sections.ts
// Every section of the Settings screen, its group, and the exact permission it checks
// (docs/superpowers/specs/2026-12-12-settings-one-place-design.md). The Settings tab, global
// search and the screen all read this list, so they agree. No icons here: src/utils/screens.ts
// imports this file, so it stays free of React.

import { hasRolePermission, type PermissionCode } from '../../utils/permissions';
import { hasModule } from '../../stores/planStore';

export type SettingsSectionId =
  | 'methods' | 'mpesa' | 'airtel' | 'paystack' | 'kra' | 'ai' | 'canva'
  | 'receipts' | 'invoices' | 'online' | 'export' | 'records';

export type SettingsGroup = 'Payments & connections' | 'Documents' | 'Online selling' | 'Data';

export interface SettingsSection {
  id: SettingsSectionId;
  group: SettingsGroup;
  label: string;
  description: string;
  /** Extra words people might search for. */
  keywords: string;
  /** Any one of these shows the section. Empty means no permission (see adminOnly). */
  permissions: PermissionCode[];
  /** Only the owner and admins (the Old records rule). */
  adminOnly?: boolean;
  /** The plan module the section needs. */
  module?: string;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'methods', group: 'Payments & connections', label: 'Payment methods', description: 'Turn payment methods on or off', keywords: 'methods cash mpesa card bank airtel turn off disable enable switch', permissions: ['payments.configure'] },
  { id: 'mpesa', group: 'Payments & connections', label: 'M-Pesa (Daraja)', description: 'Daraja keys, till number and registration', keywords: 'mpesa m-pesa daraja safaricom consumer key secret passkey shortcode till register stk', permissions: ['settings.integrations'] },
  { id: 'airtel', group: 'Payments & connections', label: 'Airtel Money', description: 'Airtel Africa developer keys', keywords: 'airtel airtel money client id secret callback merchant', permissions: ['settings.integrations'] },
  { id: 'paystack', group: 'Payments & connections', label: 'Paystack (cards and mobile money)', description: 'Cards, M-Pesa and Airtel without your own Daraja', keywords: 'paystack card cards mpesa m-pesa airtel prompt stk webhook payout secret key online card visa mastercard', permissions: ['settings.integrations'] },
  { id: 'kra', group: 'Payments & connections', label: 'KRA', description: 'Tax status, VAT and sending sales to KRA', keywords: 'kra etims tax vat turnover tot pin monthly file itax digitax', permissions: ['kra.manage', 'settings.integrations'] },
  { id: 'ai', group: 'Payments & connections', label: 'AI assistant', description: 'Where your business uses AI', keywords: 'assistant insights website messages on off ai', permissions: ['settings.integrations'], module: 'ai' },
  { id: 'canva', group: 'Payments & connections', label: 'Canva', description: 'Connect Canva for advert designs', keywords: 'canva design connect disconnect', permissions: ['marketing.manage'], module: 'online_store' },
  { id: 'receipts', group: 'Documents', label: 'Receipts & printing', description: 'Paper, shop details and printers', keywords: 'receipt printer bluetooth wifi thermal qr barcode paper', permissions: ['settings.tax'] },
  { id: 'invoices', group: 'Documents', label: 'Invoices', description: 'Layout, texts, payment details and stamp', keywords: 'invoice debt statement a5 stamp prefix number', permissions: ['settings.tax'] },
  { id: 'online', group: 'Online selling', label: 'Selling online', description: 'Delivery, fee, minimum order and website assistant', keywords: 'online delivery fee minimum order website assistant checkout', permissions: ['website.manage'], module: 'online_store' },
  { id: 'export', group: 'Data', label: 'Export data', description: 'Download records as a spreadsheet or ZIP', keywords: 'export excel spreadsheet xlsx download backup report sheets zip everything all data restore bring back', permissions: ['settings.storage', 'export.data'] },
  { id: 'records', group: 'Data', label: 'Storage & old records', description: 'Space used, and clear old crash and backup logs', keywords: 'storage used limit logs history clear delete crash backup space', permissions: [], adminOnly: true },
];

/** Anyone holding one of these may open the Settings tab. */
export const SETTINGS_PERMISSIONS: PermissionCode[] = [...new Set(SETTINGS_SECTIONS.flatMap((s) => s.permissions))];

const isAdmin = (role: string) => role === 'Owner' || role === 'Admin' || role === 'Administrator';

/** The sections this role may change, in screen order. */
export function settingsSectionsFor(role: string, has: (module: string) => boolean = hasModule): SettingsSection[] {
  return SETTINGS_SECTIONS.filter((s) =>
    (!s.module || has(s.module)) &&
    (s.adminOnly ? isAdmin(role) : s.permissions.some((p) => hasRolePermission(role, p))),
  );
}

/** The section to show: the one asked for if allowed, else the first allowed one. */
export function pickSection(requested: string | null | undefined, allowed: SettingsSection[]): SettingsSectionId | null {
  return allowed.find((s) => s.id === requested)?.id ?? allowed[0]?.id ?? null;
}
