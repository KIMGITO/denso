// The console's screens. Related screens share one page and show as tabs on it, so the list stays
// short. A Section is one tab (also what deep links and buttons open); a Page is one entry in the
// side list, the bottom bar or More.
import {
  Activity, MessagesSquare, Building2, CheckCircle2, Home, Info, LifeBuoy, Mail, Server, Settings2, ShieldCheck, Tags, Wallet,
} from 'lucide-react';
import type { ElementType } from 'react';

export type Section =
  | 'home' | 'requests' | 'modules' | 'approvals' | 'signin' | 'messages' | 'problems' | 'support' | 'companies'
  | 'money' | 'ledger' | 'running_costs' | 'plans' | 'addons' | 'trial' | 'pay' | 'costs' | 'email' | 'ai'
  | 'maintenance' | 'backups' | 'activity' | 'settings' | 'find' | 'admins' | 'profile' | 'about';

export type PageId =
  | 'home' | 'approve' | 'help' | 'companies' | 'money' | 'pricing' | 'email' | 'ai' | 'system' | 'settings' | 'admins' | 'about';

export interface ConsolePage {
  id: PageId;
  group: string;
  label: string;
  description: string;
  icon: ElementType;
  tabs: Array<{ id: Section; label: string; keywords: string }>;
}

export const PAGES: ConsolePage[] = [
  { id: 'home', group: 'Today', label: 'Home', description: 'Money, growth, break-even, use', icon: Home,
    tabs: [{ id: 'home', label: 'Home', keywords: 'overview charts statistics' }] },
  { id: 'approve', group: 'Today', label: 'Approvals', description: 'Sign-ups, modules, payments, Google sign-in addresses', icon: CheckCircle2,
    tabs: [
      { id: 'requests', label: 'Sign-ups & plans', keywords: 'requests approve signup plan change payment' },
      { id: 'modules', label: 'Modules', keywords: 'module requests addon approve' },
      { id: 'approvals', label: 'Payments', keywords: 'payments to approve paystack unlinked link mpesa card maintenance due' },
      { id: 'signin', label: 'Google sign-in', keywords: 'google sign in login website address domain origin redirect url oauth' },
    ] },
  { id: 'help', group: 'Today', label: 'Help desk', description: 'Messages, problem reports, support access', icon: LifeBuoy,
    tabs: [
      { id: 'messages', label: 'Messages', keywords: 'chat help support inbox' },
      { id: 'problems', label: 'Problem reports', keywords: 'bug report problem issue telegram alert' },
      { id: 'support', label: 'Support access', keywords: 'help access open branch' },
    ] },
  { id: 'companies', group: 'Business', label: 'Companies', description: 'Plans, add-ons, limits, trials', icon: Building2,
    tabs: [{ id: 'companies', label: 'Companies', keywords: 'tenant business suspend' }] },
  { id: 'money', group: 'Business', label: 'Money', description: 'Payments, platform books, running costs', icon: Wallet,
    tabs: [
      { id: 'money', label: 'Received & owed', keywords: 'payment billing paid owe mpesa cash' },
      { id: 'ledger', label: 'Platform books', keywords: 'ledger accounts debit credit fee rate paystack ways to pay mpesa card google apple switch' },
      { id: 'running_costs', label: 'Our running costs', keywords: 'expenses break even supabase' },
    ] },
  { id: 'pricing', group: 'Business', label: 'Plans & pricing', description: 'Plans, add-ons, free trial, paying', icon: Tags,
    tabs: [
      { id: 'plans', label: 'Plans', keywords: 'plan prices setup fee suggested' },
      { id: 'addons', label: 'Add-ons', keywords: 'addon module prices pricing maths percent' },
      { id: 'trial', label: 'Free trial & unpaid', keywords: 'free trial days grace read only suspend unpaid' },
      { id: 'pay', label: 'Paying', keywords: 'vat till payment instructions terms contact' },
      { id: 'costs', label: 'Costs to others', keywords: 'safaricom sms card domain fees estimates' },
    ] },
  { id: 'email', group: 'Setup', label: 'Email', description: 'Platform emails, sending and logs', icon: Mail,
    tabs: [{ id: 'email', label: 'Email', keywords: 'email template invitation resend bounce log' }] },
  { id: 'ai', group: 'Setup', label: 'AI', description: 'Provider, model and use for every company', icon: MessagesSquare,
    tabs: [{ id: 'ai', label: 'AI', keywords: 'provider model key limit kim' }] },
  { id: 'system', group: 'Setup', label: 'System', description: 'Maintenance, backups, admin activity', icon: Server,
    tabs: [
      { id: 'maintenance', label: 'Maintenance', keywords: 'maintenance downtime read-only outage upgrade status incident' },
      { id: 'backups', label: 'Backups', keywords: 'backup restore recovery database r2 copy' },
      { id: 'activity', label: 'Activity', keywords: 'audit log' },
    ] },
  { id: 'settings', group: 'Setup', label: 'Platform settings', description: 'Name, addresses, search engines', icon: Settings2,
    tabs: [
      { id: 'settings', label: 'Name & addresses', keywords: 'platform name domain app url verification directory' },
      { id: 'find', label: 'Get found', keywords: 'seo google bing search engines indexnow sitemap' },
    ] },
  { id: 'admins', group: 'You', label: 'Admins & profile', description: 'Platform admins and your own details', icon: ShieldCheck,
    tabs: [
      { id: 'admins', label: 'Platform admins', keywords: 'admin add invite team access remove people' },
      { id: 'profile', label: 'My profile', keywords: 'account me name phone avatar photo password sign out logout' },
    ] },
  { id: 'about', group: 'You', label: 'About this app', description: 'Version and app updates', icon: Info,
    tabs: [{ id: 'about', label: 'About this app', keywords: 'update version upgrade install download release terms privacy' }] },
];

/** The page a tab is on. */
export const pageOf = (section: Section): ConsolePage => PAGES.find((p) => p.tabs.some((t) => t.id === section)) ?? PAGES[0];

/** How many things wait on the page, over all its tabs. */
export const pageCount = (page: ConsolePage, waiting: Partial<Record<Section, number>>): number =>
  page.tabs.reduce((n, t) => n + (waiting[t.id] ?? 0), 0);

/** Opening a page lands on its first tab that has something waiting, else its first tab. */
export const landingTab = (page: ConsolePage, waiting: Partial<Record<Section, number>>): Section =>
  (page.tabs.find((t) => waiting[t.id]) ?? page.tabs[0]).id;
