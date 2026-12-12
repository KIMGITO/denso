// src/features/PlatformConsoleView.tsx
// The platform console (SaaS step 7), inside the main app. Only platform admins open it, and
// while it is open no business screen shows. Everything here goes through platform_* database
// functions that refuse anyone else (20261204001, 003, 005).
//
// What the console shows about a company is counts only (branches, staff, number of sales,
// AI use): never sales amounts, customers or products. Support access is a later step.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity, ArrowLeft, Bot, Bug, Info, Building2, CheckCircle2, ClipboardList, Coins, Database, ExternalLink, Home, LayoutGrid,
  BookOpen, LifeBuoy, LogOut, Mail, Menu, Moon, Plus, Receipt, Settings2, ShieldCheck, Sun, Tags, UserRound, Wallet, XCircle,
  Wrench,
} from 'lucide-react';
import { getSupabase } from '../services/supabaseClient';
import { useAuthStore } from '../stores/authStore';
import { useNotificationStore } from '../stores/notificationStore';
import { formatMoney } from '../utils/money';
import { SectionNav, NavSection } from '../components/shared/SectionNav';
import { useMediaQuery, WIDE_SCREEN } from '../hooks/useMediaQuery';
import { DateTimeInput, Field, NumberInput, SearchInput, TextInput } from '../components/shared/Input';
import { Segmented } from '../components/shared/Choice';
import { Switch } from '../components/shared/Switch';
import { Checkbox } from '../components/shared/Checkbox';
import { FormSheet } from '../components/shared/FormSheet';
import type { PlanModule, PlanRow } from '../stores/planStore';
import { consumeConsoleTarget, setConsoleOpen } from '../utils/platformConsole';
import { appDialog } from '../components/AppDialog';
import { openAsSupport } from '../utils/supportAccess';
import { CYCLE_TEXT, StatusPill, btnMain, btnQuiet, btnDanger, card, day, num, useCall, when, ActionBar, ConfirmButton, Note, Tabs, StorageUsage, actionTone, TONE_DOT } from './console/common';
import AboutView from './AboutView';
import ConsoleHome from './console/ConsoleHome';
import { EmailWorkspace } from './email/EmailView';
import { AiSection, CompanyAi } from './console/ConsoleAi';
import { ModuleRequests, SupportMessages } from './console/ConsoleInbox';
import ProblemReports from './console/ConsoleProblems';
import PlatformGetFound from './console/PlatformGetFound';
import { AdminsSection, ConsoleProfile } from './console/ConsoleTeam';
import ConsoleBackups from './console/ConsoleBackups';
import ConsoleMaintenance from './console/ConsoleMaintenance';
import ConsolePricingMaths from './console/ConsolePricingMaths';
import ConsoleMoney, { CompanyPayments, RecordPaymentSheet, RunningCostsSection } from './console/ConsoleMoney';
import { ApprovalsSection, LedgerSection } from './console/ConsolePaystack';
import { Loader } from '@/src/components/shared/Loader';
import MoreSheet, { type MoreItem } from '../app/MoreSheet';
import PullToRefresh from '../components/PullToRefresh';
import CountBadge from '../components/shared/CountBadge';
import { useOverlay } from '../hooks/useOverlay';
import { useUiStore } from '../stores/uiStore';
import { loadUnreadCount } from '../services/emailInbox';

type Section = 'profile' | 'admins' | 'home' | 'requests' | 'approvals' | 'ledger' | 'modules' | 'messages' | 'problems' | 'companies' | 'money' | 'support' | 'plans' | 'costs' | 'running_costs' | 'settings' | 'email' | 'ai' | 'activity' | 'backups' | 'maintenance' | 'about';

const SECTIONS: NavSection<Section>[] = [
  { id: 'home', group: 'Today', label: 'Home', description: 'Money, growth, break-even, use', icon: Home, keywords: 'overview charts statistics' },
  { id: 'requests', group: 'Today', label: 'Requests', description: 'Sign-ups and plan changes to approve', icon: ClipboardList, keywords: 'approve signup payment' },
  { id: 'approvals', group: 'Today', label: 'Payments to approve', description: 'Online payments waiting for you, and unlinked ones', icon: CheckCircle2, keywords: 'paystack approve payment unlinked link mpesa card maintenance due' },
  { id: 'modules', group: 'Today', label: 'Module requests', description: 'Modules companies asked for; approve once paid', icon: LayoutGrid, keywords: 'addon module approve' },
  { id: 'messages', group: 'Today', label: 'Messages', description: 'Support messages from companies', icon: LifeBuoy, keywords: 'chat help support inbox' },
  { id: 'problems', group: 'Today', label: 'Problem reports', description: 'Problems companies reported; resend alerts', icon: Bug, keywords: 'bug report problem issue telegram alert' },
  { id: 'companies', group: 'Companies', label: 'Companies', description: 'Plans, add-ons, limits, trials', icon: Building2, keywords: 'tenant business suspend' },
  { id: 'money', group: 'Companies', label: 'Money', description: 'Payments received and who owes', icon: Wallet, keywords: 'payment billing paid owe mpesa cash' },
  { id: 'ledger', group: 'Companies', label: 'Platform books', description: 'Money held, income, Paystack fees, fee rates', icon: BookOpen, keywords: 'ledger accounts debit credit fee rate paystack' },
  { id: 'support', group: 'Companies', label: 'Support', description: 'Branches whose owner let you in', icon: LifeBuoy, keywords: 'help access open branch' },
  { id: 'plans', group: 'Prices', label: 'Plans and prices', description: 'Plan and add-on prices', icon: Tags },
  { id: 'running_costs', group: 'Prices', label: 'Our running costs', description: 'What the platform costs us; break-even', icon: Receipt, keywords: 'expenses break even supabase' },
  { id: 'costs', group: 'Prices', label: 'Costs paid to others', description: 'Estimates the plan page shows', icon: Coins, keywords: 'safaricom sms card domain' },
  { id: 'settings', group: 'Setup', label: 'Platform settings', description: 'Name, domain, trial, VAT, terms', icon: Settings2, keywords: 'domain trial vat terms app url' },
  { id: 'email', group: 'Setup', label: 'Email', description: 'Platform emails, sending and logs', icon: Mail, keywords: 'email template invitation resend bounce log' },
  { id: 'ai', group: 'Setup', label: 'AI', description: 'Provider and model for every company', icon: Bot },
  { id: 'activity', group: 'Setup', label: 'Activity', description: 'What platform admins changed', icon: Activity, keywords: 'audit log' },
  { id: 'maintenance', group: 'Setup', label: 'Maintenance', description: 'Plan downtime, read-only windows, problem message', icon: Wrench, keywords: 'maintenance downtime read-only outage upgrade status incident' },
  { id: 'backups', group: 'Setup', label: 'Backups', description: 'Database backups, restore, health', icon: Database, keywords: 'backup restore recovery database r2 copy' },
  { id: 'profile', group: 'You', label: 'My profile', description: 'Your name, phone, picture, sign out', icon: UserRound, keywords: 'account me avatar photo password sign out logout' },
  { id: 'admins', group: 'You', label: 'Platform admins', description: 'Add or remove other admins', icon: ShieldCheck, keywords: 'admin add invite team access remove people' },
  { id: 'about', group: 'You', label: 'About this app', description: 'Version and app updates', icon: Info, keywords: 'update version upgrade install download release' },
];

/** The groups in the console's list and the More sheet, in order. */
const GROUP_NAMES = Array.from(new Set(SECTIONS.map((s) => s.group)));
/** The phone's bottom bar: the busiest sections, then everything else. */
const BAR: Array<{ id: Section | 'more'; label: string; icon: React.ElementType }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'requests', label: 'Requests', icon: ClipboardList },
  { id: 'companies', label: 'Companies', icon: Building2 },
  { id: 'money', label: 'Money', icon: Wallet },
  { id: 'more', label: 'More', icon: Menu },
];

/** The bar slides past the bottom edge while hidden, like the business screens' bar. */
const NAV_HIDDEN_SCALE = 0.94;
const NAV_SPRING = { type: 'spring', stiffness: 420, damping: 40, mass: 0.9 } as const;
const NAV_EASE = [0.32, 0.72, 0, 1] as const;
const NAV_TRANSITION = (shown: boolean) => ({
  y: NAV_SPRING,
  scale: NAV_SPRING,
  opacity: { duration: shown ? 0.22 : 0.18, ease: NAV_EASE },
});

// ============================================================================================
// Requests
// ============================================================================================
interface RequestRow {
  id: string;
  kind: 'new' | 'change';
  status: string;
  email: string | null;
  phone: string | null;
  person: string | null;
  business_name: string;
  plan_name: string;
  current_plan: string | null;
  billing_cycle: string;
  addons: string[];
  payment_reference: string | null;
  message: string | null;
  decision_note: string | null;
  created_at: string;
  decided_at: string | null;
}

function RequestsSection() {
  const { call, busy } = useCall();
  const [rows, setRows] = useState<RequestRow[] | null>(null);
  const [all, setAll] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [paid, setPaid] = useState<Record<string, number>>({});
  const [paying, setPaying] = useState<RequestRow | null>(null);
  const load = useCallback(async () => {
    const d = (await call<RequestRow[]>('platform_requests', { p_include_decided: all })) ?? [];
    setRows(d);
    const ids = d.map((r) => r.id);
    if (!ids.length) return setPaid({});
    const { data } = await getSupabase().from('platform_payments').select('request_id, amount').in('request_id', ids).is('voided_at', null);
    const sums: Record<string, number> = {};
    for (const x of (data as Array<{ request_id: string; amount: number }>) ?? []) sums[x.request_id] = (sums[x.request_id] ?? 0) + num(x.amount);
    setPaid(sums);
  }, [call, all]);
  useEffect(() => {
    load();
  }, [load]);

  const decide = async (r: RequestRow, approve: boolean) => {
    const done = await call('platform_decide_signup', { p_request_id: r.id, p_approve: approve, p_note: notes[r.id]?.trim() || null },
      approve ? (r.kind === 'change' ? 'Plan changed.' : 'Approved. They can set up their business now.') : 'Turned down.');
    if (done) load();
  };

  return (
    <div className="space-y-3">
      <Segmented
        size="sm"
        ariaLabel="Which requests"
        value={all ? 'all' : 'waiting'}
        onChange={(v) => setAll(v === 'all')}
        options={[{ id: 'waiting', label: 'Waiting' }, { id: 'all', label: 'Last 90 days' }]}
      />
      {rows === null && <Loader />}
      {rows?.length === 0 && <p className="text-sm text-app-text-muted">Nothing waiting.</p>}
      {rows?.map((r) => (
        <div key={r.id} className={`${card} space-y-2 text-sm`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{r.business_name}</span>
            <span className="rounded-full bg-app-bg px-2 py-0.5 text-[11px] font-semibold text-app-text-muted">
              {r.kind === 'change' ? `Change from ${r.current_plan ?? '?'}` : 'New company'}
            </span>
            {r.status !== 'pending' && <span className="text-[11px] font-semibold text-app-text-muted">{r.status}</span>}
            <span className="ml-auto text-[11px] text-app-text-muted">{when(r.created_at)}</span>
          </div>
          <p className="text-xs text-app-text-muted">
            {r.person ?? 'Someone'}   {r.email ?? 'no email'}{r.phone ? `   ${r.phone}` : ''}
          </p>
          <p className="text-xs">
            <b>{r.plan_name}</b>, {CYCLE_TEXT[r.billing_cycle] ?? r.billing_cycle}
            {r.addons.length > 0 && ` + ${r.addons.join(', ')}`}
            {'   '}
            {r.payment_reference ? <>they gave code <span className="font-mono font-semibold">{r.payment_reference}</span></> : 'no payment code given'}
          </p>
          <p className={`text-xs font-semibold ${paid[r.id] ? 'text-emerald-600' : 'text-amber-600'}`}>
            {paid[r.id] ? `Payment recorded: ${formatMoney(paid[r.id])}` : 'No payment recorded yet'}
          </p>
          {r.message && <p className="text-xs italic text-app-text-muted">"{r.message}"</p>}
          {r.decision_note && <p className="text-xs text-app-text-muted">Note: {r.decision_note}</p>}
          {r.status === 'pending' && (
            <div className="flex flex-wrap items-end gap-2 pt-1">
              <TextInput
                size="sm"
                className="flex-1 min-w-[12rem]"
                placeholder="Note (they see it if turned down)"
                value={notes[r.id] ?? ''}
                onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
              />
              <button type="button" disabled={busy} className={btnQuiet} onClick={() => decide(r, false)}><XCircle size={14} /> Turn down</button>
              <button type="button" disabled={busy} className={btnQuiet} onClick={() => setPaying(r)}><Plus size={14} /> Record payment</button>
              <button type="button" disabled={busy || !paid[r.id]} className={btnMain} onClick={() => decide(r, true)}
                title={paid[r.id] ? undefined : 'Record their payment first'}><CheckCircle2 size={14} /> Approve</button>
            </div>
          )}
        </div>
      ))}
      <p className="text-[11px] text-app-text-muted">
        Check the money arrived, record it, then approve. The days they get come from the payment. Turning a request down voids its payment on record, for a refund.
      </p>
      {paying && (
        <RecordPaymentSheet
          requestId={paying.id}
          title={`${paying.business_name}   ${paying.plan_name}, ${CYCLE_TEXT[paying.billing_cycle] ?? paying.billing_cycle}`}
          suggestedReference={paying.payment_reference}
          onClose={() => setPaying(null)}
          onDone={() => { setPaying(null); load(); }}
        />
      )}
    </div>
  );
}

// ============================================================================================
// Companies
// ============================================================================================
interface TenantRow {
  tenant_id: string;
  name: string;
  owner_name: string | null;
  owner_email: string | null;
  plan: string;
  plan_name: string;
  status: string;
  trial_ends_at: string | null;
  period_end: string | null;
  addons: string[] | null;
  branches: number;
  max_branches: number;
  staff: number;
  max_staff: number;
  created_at: string;
  last_sale_at: string | null;
  /** Set when a platform admin deleted it: kept until purge_after, then deleted for good (20261227001). */
  archived_at: string | null;
  purge_after: string | null;
  archive_reason: string | null;
}

function CompaniesSection({ plans, modules, openId, onOpened }: { plans: PlanRow[]; modules: PlanModule[]; openId?: string | null; onOpened?: () => void }) {
  const { call } = useCall();
  const [rows, setRows] = useState<TenantRow[] | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<TenantRow | null>(null);
  const load = useCallback(() => call<TenantRow[]>('platform_tenants').then((d) => setRows(d ?? [])), [call]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!openId || !rows) return;
    const r = rows.find((x) => x.tenant_id === openId);
    if (r) setOpen(r);
    onOpened?.();
  }, [openId, rows, onOpened]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => !t || `${r.name} ${r.owner_name ?? ''} ${r.owner_email ?? ''} ${r.plan_name}`.toLowerCase().includes(t));
  }, [rows, q]);

  if (open) {
    // The sheet follows the list, so an archive or restore shows at once.
    const current = rows?.find((x) => x.tenant_id === open.tenant_id) ?? open;
    return <CompanySheet row={current} plans={plans} modules={modules} onClose={() => setOpen(null)} onChanged={load} />;
  }
  return (
    <div className="space-y-3">
      <SearchInput value={q} onChange={setQ} placeholder="Search companies, owners, plans" />
      {rows === null && <Loader />}
      {rows && shown.length === 0 && <p className="text-sm text-app-text-muted">No companies.</p>}
      <div className="space-y-2">
        {shown.map((r) => (
          <button
            key={r.tenant_id}
            type="button"
            onClick={() => setOpen(r)}
            className={`${card} w-full text-left hover:ring-amber-500/40 cursor-pointer`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-sm">{r.name}</span>
              <StatusPill status={r.status} />
              {r.purge_after && (
                <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold bg-red-500/15 text-red-600">Deletes on {day(r.purge_after)}</span>
              )}
              <span className="text-xs text-app-text-muted">{r.plan_name}</span>
            </div>
            <p className="mt-1 text-xs text-app-text-muted">
              {r.owner_name ?? 'No owner'}{r.owner_email ? `   ${r.owner_email}` : ''}   {r.branches}/{r.max_branches} branches   {r.staff}/{r.max_staff} staff
              {r.status === 'trial' && r.trial_ends_at ? `   trial ends ${day(r.trial_ends_at)}` : ''}
              {r.period_end ? `   paid to ${day(r.period_end)}` : ''}
              {`   last sale ${r.last_sale_at ? day(r.last_sale_at) : 'never'}`}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

interface TenantDetail {
  plan: { status: string; own_ai_key: boolean } | null;
  subscription: {
    plan_code: string;
    status: 'trial' | 'active' | 'suspended';
    billing_cycle: string;
    trial_ends_at: string | null;
    period_end: string | null;
    addons: string[];
    custom_limits: Record<string, unknown>;
    note: string | null;
  };
  branches: Array<{ id: string; name: string; website_slug: string | null; website_home: string | null; staff: number; sales_30_days: number; last_sale_at: string | null }>;
  ai_today: { calls: number; refused: number } | null;
  ai_30_days: number;
  history: Array<{ action: string; details: Record<string, unknown>; at: string }>;
}

const LIMITS: Array<[string, string]> = [
  ['max_branches', 'Branches'],
  ['max_staff', 'Staff'],
  ['storage_mb', 'Storage (MB)'],
  ['ai_daily_cap', 'AI questions a day'],
];

function CompanySheet({ row, plans, modules, onClose, onChanged }: {
  row: TenantRow; plans: PlanRow[]; modules: PlanModule[]; onClose: () => void; onChanged: () => void;
}) {
  const { call, busy } = useCall();
  const [d, setD] = useState<TenantDetail | null>(null);
  const [plan, setPlan] = useState(row.plan);
  const [cycle, setCycle] = useState('monthly');
  const [agreed, setAgreed] = useState<number | null>(null);
  const [agreedNote, setAgreedNote] = useState('');
  const [useAgreed, setUseAgreed] = useState(false);
  const [suspending, setSuspending] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteName, setDeleteName] = useState('');
  const [payKey, setPayKey] = useState(0);
  const [addons, setAddons] = useState<string[]>([]);
  const [limits, setLimits] = useState<Record<string, number | null>>({});
  const [extra, setExtra] = useState<string[]>([]);
  const [paidMods, setPaidMods] = useState<string[]>([]);
  const [days, setDays] = useState<number | null>(7);
  const [tab, setTab] = useState<'overview' | 'plan' | 'payments' | 'limits' | 'branches' | 'history' | 'settings'>('overview');
  const [pending, setPending] = useState<PendingAction | null>(null);

  const load = useCallback(async () => {
    const r = await call<TenantDetail>('platform_tenant_detail', { p_tenant_id: row.tenant_id });
    if (!r) return;
    setD(r);
    const s = r.subscription;
    setPlan(s.plan_code);
    setCycle(s.billing_cycle === 'trial' ? 'monthly' : s.billing_cycle);
    const { data: sub } = await getSupabase().from('tenant_subscriptions').select('agreed_price, agreed_note').eq('tenant_id', row.tenant_id).maybeSingle();
    setAgreed(sub?.agreed_price ?? null);
    setUseAgreed(sub?.agreed_price != null);
    setAgreedNote(sub?.agreed_note ?? '');
    setAddons(s.addons ?? []);
    const c = s.custom_limits ?? {};
    setLimits(Object.fromEntries(LIMITS.map(([k]) => [k, typeof c[k] === 'number' ? (c[k] as number) : null])));
    setExtra(Array.isArray(c.modules) ? (c.modules as string[]) : []);
    const { data: paid } = await getSupabase().from('module_requests').select('module_key').eq('tenant_id', row.tenant_id).eq('status', 'approved').not('payment_id', 'is', null);
    setPaidMods(((paid as any[]) ?? []).map((x) => x.module_key));
    const { data: wait } = await getSupabase().from('platform_pending_actions').select('id, action, reason, run_at')
      .eq('tenant_id', row.tenant_id).is('cancelled_at', null).is('done_at', null).maybeSingle();
    setPending((wait as PendingAction | null) ?? null);
  }, [call, row.tenant_id]);
  useEffect(() => {
    load();
  }, [load]);

  const chosen = plans.find((p) => p.code === plan);
  const after = async (res: unknown, warn = true) => {
    if (!res) return;
    const w = (res as { warnings?: string[] }).warnings;
    if (warn && w?.length) useNotificationStore.getState().showToast('Over the new plan', w.join(' '), undefined, 'info');
    onChanged();
    load();
  };

  const kind = chosen?.kind ?? 'subscription';
  const effCycle = kind === 'trial' ? 'trial' : kind === 'perpetual' ? 'one_time' : cycle;
  const listPrice = kind === 'perpetual' ? chosen?.one_time_price : effCycle === 'annual' ? chosen?.annual_price : chosen?.monthly_price;
  const needsAgreed = (effCycle === 'monthly' || effCycle === 'annual' || effCycle === 'one_time') && listPrice == null;
  const savePlan = async () =>
    after(await call('platform_change_plan', {
      p_tenant_id: row.tenant_id, p_plan_code: plan, p_cycle: effCycle,
      p_agreed_price: (useAgreed || needsAgreed) && effCycle !== 'manual' ? agreed : null,
      p_agreed_note: agreedNote.trim() || null,
    }, effCycle === 'manual' ? 'Saved. Free, no end date.' : effCycle === 'trial' ? 'Saved. On a trial.' : 'Saved. The paid-up date comes from their payments.'));
  const letBackIn = async () => after(await call('platform_set_suspended', { p_tenant_id: row.tenant_id, p_suspended: false, p_reason: null }, 'Company let back in.'), false);
  // Suspend and Delete wait 3 minutes on the server (20261228002); Cancel stops them.
  const suspendCompany = async () => {
    const r = await call('platform_schedule_action', { p_tenant_id: row.tenant_id, p_action: 'suspend', p_reason: suspendReason.trim() },
      'Suspends in 3 minutes. You can cancel until then.');
    if (r) {
      setSuspending(false);
      setSuspendReason('');
      after(r, false);
    }
  };
  const cancelPending = async () => after(await call('platform_cancel_action', { p_tenant_id: row.tenant_id }, 'Cancelled. Nothing changed.'), false);
  const runDue = useCallback(async () => {
    const { data, error } = await getSupabase().rpc('platform_run_due_action', { p_tenant_id: row.tenant_id });
    const res = data as { ran?: boolean; action?: string; error?: string | null } | null;
    if (!error && res?.ran) {
      const toast = useNotificationStore.getState().showToast;
      if (res.error) toast('It did not run', res.error, undefined, 'error');
      else toast(res.action === 'delete' ? 'Company deleted (kept 14 days)' : 'Company suspended', '', undefined, 'success');
    }
    onChanged();
    load();
  }, [row.tenant_id, onChanged, load]);

  // Delete = archive now (suspended, kept 14 days), deleted for good by the nightly job after.
  const archiveCompany = async () => {
    const r = await call('platform_schedule_action', { p_tenant_id: row.tenant_id, p_action: 'delete', p_reason: deleteReason.trim(), p_confirm_name: deleteName },
      'Deletes in 3 minutes. You can cancel until then.');
    if (r) {
      setDeleting(false);
      setDeleteReason('');
      setDeleteName('');
      after(r, false);
    }
  };
  const restoreCompany = async () => after(await call('platform_restore_company', { p_tenant_id: row.tenant_id }, 'Company restored. Nothing was deleted.'), false);
  const nameMatches = deleteName.trim().toLowerCase() === row.name.trim().toLowerCase();

  const saveAddons = async () => after(await call('platform_set_addons', { p_tenant_id: row.tenant_id, p_addons: addons }, 'Add-ons saved.'), false);
  const saveLimits = async () => {
    const body: Record<string, unknown> = {};
    for (const [k] of LIMITS) if (limits[k] != null) body[k] = limits[k];
    if (extra.length) body.modules = extra;
    after(await call('platform_set_custom_limits', { p_tenant_id: row.tenant_id, p_limits: body }, 'Limits saved.'), false);
  };
  const extendTrial = async () => after(await call('platform_extend_trial', { p_tenant_id: row.tenant_id, p_days: days }, 'Trial extended.'), false);

  const sellable = plans.filter((p) => p.active);
  const addable = modules.filter((m) => m.addable);
  // Switching off a module they paid for asks first; an add-on with no price cannot be switched on.
  const toggleModule = async (key: string, on: boolean, set: React.Dispatch<React.SetStateAction<string[]>>) => {
    if (!on && paidMods.includes(key)) {
      const name = modules.find((m) => m.key === key)?.name ?? key;
      const ok = await appDialog.confirm({ title: `Switch off ${name}?`, message: `${row.name} paid for this module. Switch it off only if the payment was refunded or the paid time is over.`, confirmLabel: 'Switch off', cancelLabel: 'Keep it on', destructive: true });
      if (!ok) return;
    }
    set((x) => (on ? [...new Set([...x, key])] : x.filter((y) => y !== key)));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onClose} className={btnQuiet}><ArrowLeft size={14} /> All companies</button>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold truncate">{row.name}</p>
          <p className="text-xs text-app-text-muted truncate">{row.owner_name ?? 'No owner'}{row.owner_email ? `   ${row.owner_email}` : ''}</p>
        </div>
        {d && <StatusPill status={(d.plan as any)?.status ?? d.subscription.status} />}
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview' }, { id: 'plan', label: 'Change plan' }, { id: 'payments', label: 'Payments' },
          { id: 'limits', label: 'Limits & modules' }, { id: 'branches', label: 'Branches' }, { id: 'history', label: 'History' },
          { id: 'settings', label: 'Settings', badge: pending ? 1 : undefined },
        ]}
      />
      {!d ? (
        <Loader />
      ) : (
        <div className="space-y-5 text-sm">
          {tab === 'overview' && (
            <section className={`${card} space-y-3`}>
              <div className="grid gap-3 sm:grid-cols-3">
                <div><p className="text-xs text-app-text-muted">Plan</p><p className="font-semibold">{plans.find((p) => p.code === d.subscription.plan_code)?.name ?? d.subscription.plan_code}</p></div>
                <div><p className="text-xs text-app-text-muted">How they pay</p><p className="font-semibold">{CYCLE_TEXT[d.subscription.billing_cycle] ?? d.subscription.billing_cycle}</p></div>
                <div><p className="text-xs text-app-text-muted">Paid up to</p><p className="font-semibold">{d.subscription.period_end ? day(d.subscription.period_end) : d.subscription.status === 'trial' ? `Trial ends ${day(d.subscription.trial_ends_at)}` : '-'}</p></div>
                <div><p className="text-xs text-app-text-muted">Branches</p><p className="font-semibold">{row.branches}/{row.max_branches}</p></div>
                <div><p className="text-xs text-app-text-muted">Staff</p><p className="font-semibold">{row.staff}/{row.max_staff}</p></div>
                <div><p className="text-xs text-app-text-muted">AI questions</p><p className="font-semibold">{d.ai_today?.calls ?? 0} today, {d.ai_30_days} in 30 days</p></div>
              </div>
              <StorageUsage tenantId={row.tenant_id} />
              {row.purge_after ? (
                <Note tone="danger">
                  Deleted on {day(row.archived_at)}{row.archive_reason ? ` (${row.archive_reason})` : ''}. Suspended until {day(row.purge_after)}, then every branch,
                  sale, customer and record is deleted for good. Restore it before then to keep it.
                </Note>
              ) : d.subscription.status === 'suspended' && <Note tone="danger">Suspended. Their staff can't sell or change anything.</Note>}
              {pending && <PendingNote pending={pending} name={row.name} onOpen={() => setTab('settings')} />}
            </section>
          )}
          {tab === 'settings' && (
            <CompanySettings
              row={row} status={d.subscription.status} busy={busy} days={days} setDays={setDays} pending={pending}
              onExtend={extendTrial} onLetBackIn={letBackIn} onRestore={restoreCompany} onCancel={cancelPending} onDue={runDue}
              onSuspend={() => setSuspending(true)} onDelete={() => setDeleting(true)}
            />
          )}
          {tab === 'plan' && (
          <section className={`${card} space-y-3`}>
            <Note tone="warn">Changing the plan changes what this company can use. Pick, check the price, then save and confirm.</Note>
            <Field label="Plan" group>
              <div className="flex flex-wrap gap-1.5">
                {sellable.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => setPlan(p.code)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold ring-1 ${plan === p.code ? 'bg-amber-500 text-slate-950 ring-amber-500' : 'bg-app-bg ring-app-border'}`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </Field>
            {kind === 'subscription' && (
              <Field label="How they pay" group>
                <Segmented
                  size="sm"
                  value={cycle}
                  onChange={setCycle}
                  options={[{ id: 'monthly', label: 'Monthly' }, { id: 'annual', label: 'Yearly' }, { id: 'manual', label: 'Free' }]}
                />
              </Field>
            )}
            {effCycle !== 'trial' && effCycle !== 'manual' && (
              <div className="rounded-xl bg-app-bg p-3 space-y-3">
                <p className="text-xs">
                  <span className="text-app-text-muted">List price: </span>
                  <span className="font-semibold tabular-nums">
                    {listPrice == null ? 'none (ask us)' : `${formatMoney(num(listPrice))} ${effCycle === 'annual' ? 'a year' : effCycle === 'one_time' ? 'once' : 'a month'}`}
                  </span>
                  {chosen?.kind === 'subscription' && addons.length > 0 && <span className="text-app-text-muted"> plus add-ons</span>}
                </p>
                {!needsAgreed && (
                  <Switch checked={useAgreed} onChange={setUseAgreed} label="Agreed a different price"
                    description="Only when you negotiated it. Their days are worked out from this price." />
                )}
                {(useAgreed || needsAgreed) && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={effCycle === 'one_time' ? 'Agreed price, whole licence (KSh)' : 'Agreed price a month (KSh)'}
                      hint={effCycle === 'annual' ? 'A year costs 12 times this' : undefined}>
                      <NumberInput value={agreed} onChange={setAgreed} decimals={0} min={0} />
                    </Field>
                    <Field label="What was agreed" hint="Their owner can see this"><TextInput value={agreedNote} onChange={(e) => setAgreedNote(e.target.value)} placeholder="e.g. launch price for 6 months" /></Field>
                  </div>
                )}
                {(useAgreed || needsAgreed) && agreed != null && listPrice != null && effCycle !== 'one_time' && (
                  <p className="text-[11px] text-app-text-muted">
                    {formatMoney(Math.max(0, num(effCycle === 'annual' ? num(listPrice) / 12 : listPrice) - agreed))} a month below the list price.
                  </p>
                )}
              </div>
            )}
            {effCycle === 'manual' && <p className="text-xs text-app-text-muted">Free: no payments, no end date. Use it for your own test companies or partners.</p>}
            <ActionBar left={plan === d.subscription.plan_code ? 'This is their current plan.' : `Now: ${plans.find((p) => p.code === d.subscription.plan_code)?.name ?? d.subscription.plan_code}`}>
              <button type="button" className={btnQuiet} onClick={() => setTab('overview')}>Cancel</button>
              <ConfirmButton
                tone="save"
                label="Save plan"
                disabled={busy || ((useAgreed || needsAgreed) && effCycle !== 'manual' && effCycle !== 'trial' && agreed == null)}
                question={`Put ${row.name} on ${chosen?.name ?? plan}?`}
                details={`${CYCLE_TEXT[effCycle] ?? effCycle}${(useAgreed || needsAgreed) && agreed != null ? `, agreed ${formatMoney(agreed)}` : listPrice != null ? `, ${formatMoney(num(listPrice))}` : ''}. Modules and limits follow the new plan.`}
                confirmLabel="Yes, change plan"
                onConfirm={savePlan}
              />
            </ActionBar>
          </section>
          )}

          {tab === 'payments' && (
          <section className={`${card} space-y-3`}>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-semibold">Payments</h4>
              <StatusPill status={(d.plan as any)?.status ?? d.subscription.status} />
              <span className="text-xs text-app-text-muted">
                {d.subscription.billing_cycle === 'one_time'
                  ? (d.subscription.period_end ? 'Licence not fully paid' : 'Licence paid')
                  : d.subscription.billing_cycle === 'monthly' || d.subscription.billing_cycle === 'annual'
                    ? `Paid up to ${d.subscription.period_end ? day(d.subscription.period_end) : 'not paid yet'}`
                    : ''}
              </span>
            </div>
            <CompanyPayments tenantId={row.tenant_id} name={row.name} cycle={d.subscription.billing_cycle} reloadKey={payKey} onChanged={() => { setPayKey((k) => k + 1); onChanged(); load(); }} />
          </section>
          )}

          {tab === 'limits' && d.plan?.own_ai_key && <CompanyAi tenantId={row.tenant_id} />}

          {tab === 'limits' && chosen?.kind === 'subscription' && d.subscription.plan_code === plan && (
            <section className={`${card} space-y-2`}>
              <h4 className="font-semibold">Add-ons</h4>
              {addable.map((m) => (
                <Checkbox
                  key={m.key}
                  checked={addons.includes(m.key)}
                  onChange={(on) => toggleModule(m.key, on, setAddons)}
                  disabled={m.addon_monthly_price == null && !addons.includes(m.key)}
                  label={m.name}
                  description={m.addon_monthly_price != null ? `${formatMoney(num(m.addon_monthly_price))} a month${paidMods.includes(m.key) ? '   paid' : ''}` : 'Price not set, cannot be added'}
                />
              ))}
              <ActionBar>
                <ConfirmButton tone="save" label="Save add-ons" disabled={busy} question={`Save add-ons for ${row.name}?`} details={addons.length ? addons.join(', ') : 'No add-ons.'} onConfirm={saveAddons} />
              </ActionBar>
            </section>
          )}

          {tab === 'limits' && (
          <section className={`${card} space-y-3`}>
            <h4 className="font-semibold">Own limits</h4>
            <p className="text-xs text-app-text-muted">Only for this company. Empty = the plan's limit.</p>
            <div className="grid grid-cols-2 gap-3">
              {LIMITS.map(([k, label]) => (
                <Field key={k} label={label}>
                  <NumberInput value={limits[k]} onChange={(v) => setLimits((l) => ({ ...l, [k]: v }))} decimals={0} min={k === 'max_branches' ? 1 : 0} />
                </Field>
              ))}
            </div>
            <Field label="Extra modules" group>
              <div className="grid gap-1 sm:grid-cols-2">
                {modules.map((m) => (
                  <Checkbox
                    key={m.key}
                    checked={extra.includes(m.key)}
                    onChange={(on) => toggleModule(m.key, on, setExtra)}
                    description={paidMods.includes(m.key) ? 'Paid' : undefined}
                    label={m.name}
                  />
                ))}
              </div>
            </Field>
            <ActionBar>
              <ConfirmButton tone="save" label="Save limits" disabled={busy} question={`Save own limits for ${row.name}?`} details="These replace the plan's limits for this company only." onConfirm={saveLimits} />
            </ActionBar>
          </section>
          )}

          {tab === 'branches' && (
          <section className="space-y-2">
            {d.branches.map((b) => (
              <div key={b.id} className="rounded-xl bg-app-bg p-3 text-xs">
                <span className="font-semibold text-sm">{b.name}</span>
                <p className="text-app-text-muted mt-0.5">
                  {b.staff} staff   {b.sales_30_days} sales in 30 days   last sale {b.last_sale_at ? day(b.last_sale_at) : 'never'}
                </p>
                {b.website_home && (
                  <a href={`https://${b.website_home}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 mt-1 font-semibold text-amber-600">
                    {b.website_home} <ExternalLink size={11} aria-hidden />
                  </a>
                )}
              </div>
            ))}
            <p className="text-xs text-app-text-muted">
              AI: {d.ai_today?.calls ?? 0} questions today{d.ai_today?.refused ? ` (${d.ai_today.refused} over the cap)` : ''}, {d.ai_30_days} in 30 days.
            </p>
          </section>
          )}

          {tab === 'history' && (
            <section className={`${card} space-y-2`}>
              {d.history.length === 0 && <p className="text-xs text-app-text-muted">Nothing changed yet.</p>}
              {d.history.map((h, i) => <LogRow key={i} action={h.action} details={h.details} at={h.at} />)}
            </section>
          )}
        </div>
      )}
      {deleting && d && (
        <FormSheet
          title={`Delete ${row.name}?`}
          onClose={() => setDeleting(false)}
          footer={
            <div className="flex gap-2 justify-end">
              <button type="button" className={btnQuiet} onClick={() => setDeleting(false)}>Keep it</button>
              <button type="button" className={btnDanger} disabled={busy || deleteReason.trim().length < 3 || !nameMatches} onClick={archiveCompany}>Delete in 3 minutes</button>
            </div>
          }
        >
          <div className="space-y-3 text-sm">
            <Note tone="warn">It runs 3 minutes after you press Delete. You can cancel until then.</Note>
            <ul className="rounded-xl bg-app-bg p-3 text-xs space-y-1 list-disc pl-5">
              <li>It is suspended: all {d.branches.length} {d.branches.length === 1 ? 'branch stops' : 'branches stop'} and {d.branches.reduce((n, b) => n + b.staff, 0)} staff can't sell or change anything.</li>
              <li>The owner is emailed the reason and the delete date, with reminders 7, 3 and 1 days before, and again when it is deleted or restored.</li>
              <li>It is kept for 14 days. You can restore it until then.</li>
              <li>After 14 days every branch is deleted for good, with its sales ({d.branches.reduce((n, b) => n + b.sales_30_days, 0)} in the last 30 days), stock, customers, books and website. This can't be undone.</li>
              <li>Kept after that: the company name, who owned it, and the payments they made to you.</li>
            </ul>
            <Field label="Why (sent to the owner)"><TextInput value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="e.g. owner asked to close the account" autoFocus /></Field>
            <Field label={`Type ${row.name} to confirm`}><TextInput value={deleteName} onChange={(e) => setDeleteName(e.target.value)} placeholder={row.name} /></Field>
          </div>
        </FormSheet>
      )}
      {suspending && d && (
        <FormSheet
          title={`Suspend ${row.name}?`}
          onClose={() => setSuspending(false)}
          footer={
            <div className="flex gap-2 justify-end">
              <button type="button" className={btnQuiet} onClick={() => setSuspending(false)}>Keep them open</button>
              <button type="button" className={btnDanger} disabled={busy || suspendReason.trim().length < 3} onClick={suspendCompany}>Suspend in 3 minutes</button>
            </div>
          }
        >
          <div className="space-y-3 text-sm">
            <Note tone="warn">It runs 3 minutes after you press Suspend. You can cancel until then.</Note>
            <ul className="rounded-xl bg-app-bg p-3 text-xs space-y-1 list-disc pl-5">
              <li>All {d.branches.length} {d.branches.length === 1 ? 'branch stops' : 'branches stop'} at once: {d.branches.reduce((n, b) => n + b.staff, 0)} staff can't sell or change anything.</li>
              <li>Their {d.branches.filter((b) => b.website_home).length ? 'online shop closes' : 'records stay as they are'}; nothing is deleted.</li>
              <li>{d.branches.reduce((n, b) => n + b.sales_30_days, 0)} sales were made in the last 30 days.</li>
              <li>Letting them back in later does not add paid days.</li>
            </ul>
            <Field label="Why (sent to the owner)"><TextInput value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} placeholder="e.g. not paid after reminders" autoFocus /></Field>
          </div>
        </FormSheet>
      )}
    </div>
  );
}

type PendingAction = { id: string; action: 'suspend' | 'delete'; reason: string; run_at: string };

/** Seconds left until a waiting action runs; calls onDue once when it reaches zero. */
function useCountdown(runAt: string | undefined, onDue: () => void) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!runAt) return;
    let fired = false;
    const tick = () => {
      const s = Math.max(0, Math.ceil((new Date(runAt).getTime() - Date.now()) / 1000));
      setLeft(s);
      if (s === 0 && !fired) {
        fired = true;
        // A second after the server time, so the database agrees it is due.
        setTimeout(onDue, 1000);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [runAt, onDue]);
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

function PendingNote({ pending, name, onOpen }: { pending: PendingAction; name: string; onOpen: () => void }) {
  return (
    <Note tone="danger">
      {pending.action === 'delete' ? 'Deleting' : 'Suspending'} {name} at {when(pending.run_at)}.{' '}
      <button type="button" className="underline font-semibold cursor-pointer" onClick={onOpen}>Open Settings to cancel</button>
    </Note>
  );
}

/** Company Settings tab: trial, access, and the danger zone (suspend / delete wait 3 minutes). */
function CompanySettings({ row, status, busy, days, setDays, pending, onExtend, onLetBackIn, onRestore, onCancel, onDue, onSuspend, onDelete }: {
  row: TenantRow; status: string; busy: boolean; days: number | null; setDays: (v: number | null) => void; pending: PendingAction | null;
  onExtend: () => unknown; onLetBackIn: () => unknown; onRestore: () => unknown; onCancel: () => unknown; onDue: () => void;
  onSuspend: () => void; onDelete: () => void;
}) {
  const clock = useCountdown(pending?.run_at, onDue);
  const archived = !!row.purge_after;
  const dangerRow = 'flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0';
  const btnOutlineDanger = 'inline-flex items-center justify-center rounded-xl px-3.5 py-2 text-xs font-semibold border border-red-500/60 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white transition disabled:opacity-50 cursor-pointer';
  return (
    <div className="space-y-4">
      {status === 'trial' && !archived && (
        <section className={`${card} space-y-3`}>
          <div>
            <p className="font-semibold">Trial</p>
            <p className="text-xs text-app-text-muted">Give them more days to try it.</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Make the trial longer by (days)">
              <NumberInput value={days} onChange={setDays} decimals={0} min={1} max={90} className="w-28" />
            </Field>
            <ConfirmButton tone="info" label="Extend trial" disabled={busy || !days} question={`Extend ${row.name}'s trial by ${days} days?`} onConfirm={onExtend} />
          </div>
        </section>
      )}

      {(archived || status === 'suspended') && (
        <section className="rounded-2xl p-4 ring-1 ring-emerald-500/40 bg-emerald-500/5 space-y-3">
          <div>
            <p className="font-semibold text-emerald-700 dark:text-emerald-400">{archived ? 'Take it back' : 'Let them back in'}</p>
            <p className="text-xs text-app-text-muted">
              {archived
                ? `Set to be deleted on ${day(row.purge_after)}. Restore it to keep everything.`
                : 'Their staff can work again. No paid days are added.'}
            </p>
          </div>
          {archived ? (
            <ConfirmButton tone="save" label="Restore company" disabled={busy} question={`Restore ${row.name}?`}
              details="It won't be deleted. If it was suspended before, it stays suspended; otherwise their staff can work again." onConfirm={onRestore} />
          ) : (
            <ConfirmButton tone="save" label="Let them back in" disabled={busy} question={`Let ${row.name} back in?`} details="Their staff can work again. No paid days are added." onConfirm={onLetBackIn} />
          )}
        </section>
      )}

      {!archived && (
        <section className="rounded-2xl ring-2 ring-red-500/50 bg-red-500/5 p-4 space-y-3">
          <div>
            <p className="font-semibold text-red-600 dark:text-red-400">Danger zone</p>
            <p className="text-xs text-app-text-muted">These wait 3 minutes after you confirm. You can cancel until then.</p>
          </div>
          {pending ? (
            <div className="rounded-xl bg-red-600 text-white p-4 flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{pending.action === 'delete' ? 'Deleting' : 'Suspending'} {row.name} in</p>
                <p className="text-3xl font-bold tabular-nums">{clock}</p>
                <p className="text-xs opacity-90 truncate">Why: {pending.reason}</p>
              </div>
              <button type="button" disabled={busy} onClick={onCancel}
                className="rounded-xl bg-white text-red-700 px-4 py-2.5 text-sm font-bold hover:bg-red-50 disabled:opacity-60 cursor-pointer">Cancel</button>
            </div>
          ) : (
            <div className="divide-y divide-red-500/20">
              {status !== 'suspended' && (
                <div className={dangerRow}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">Suspend company</p>
                    <p className="text-xs text-app-text-muted">Every branch stops at once and the online shop closes. Nothing is deleted.</p>
                  </div>
                  <button type="button" disabled={busy} className={btnOutlineDanger} onClick={onSuspend}>Suspend</button>
                </div>
              )}
              <div className={dangerRow}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">Delete company</p>
                  <p className="text-xs text-app-text-muted">Suspended and kept 14 days, then every branch and record is deleted for good.</p>
                </div>
                <button type="button" disabled={busy} className={btnOutlineDanger} onClick={onDelete}>Delete</button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

const ACTION_TEXT: Record<string, string> = {
  plan_set: 'Plan set',
  payment_recorded: 'Payment recorded',
  payment_voided: 'Payment voided',
  suspended: 'Suspended',
  unsuspended: 'Let back in',
  company_archived: 'Company deleted (kept 14 days)',
  company_restored: 'Company restored',
  company_purged: 'Company deleted for good',
  company_purge_failed: 'Deleting the company failed',
  company_paid: 'First payment in, company opened',
  unpaid_company_deleted: 'Never paid for in 7 days, deleted',
  unpaid_cleanup_failed: 'Deleting the unpaid company failed',
  danger_scheduled: 'Suspend or delete started (3 min)',
  danger_cancelled: 'Suspend or delete cancelled',
  danger_failed: 'Suspend or delete failed',
  company_ai: 'Their AI set up',
  running_cost: 'Running cost saved',
  running_cost_deleted: 'Running cost removed',
  addons_set: 'Add-ons set',
  custom_limits_set: 'Own limits set',
  trial_extended: 'Trial extended',
  signup_requested: 'Sign-up requested',
  signup_approved: 'Request approved',
  signup_rejected: 'Request turned down',
  plan_change_requested: 'Plan change requested',
  settings_changed: 'Platform settings changed',
  plan_prices: 'Plan prices changed',
  addon_prices: 'Add-on prices changed',
  cost_estimate_saved: 'Cost estimate saved',
  ai_settings: 'AI settings changed',
  support_allowed: 'Owner allowed support',
  support_opened: 'Support opened a branch',
  support_ended: 'Support ended',
  module_requested: 'Module requested',
  module_approved: 'Module approved',
  module_rejected: 'Module turned down',
  admin_added: 'Platform admin added',
  admin_invited: 'Platform admin invited',
  admin_invite_cancelled: 'Admin invite cancelled',
  admin_invite_declined: 'Admin invite declined',
  admin_rights_changed: 'Admin rights changed',
  admin_removed: 'Platform admin removed',
};


function detailText(details: Record<string, unknown>): string {
  return Object.entries(details ?? {})
    .filter(([k, v]) => v != null && v !== '' && k !== 'request' && k !== 'id')
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${Array.isArray(v) ? v.join(', ') || 'none' : typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join('   ');
}

/** One colour-coded log line: dot + title + when, details underneath. */
function LogRow({ action, details, at, company }: { action: string; details: Record<string, unknown>; at: string; company?: string }) {
  const tone = actionTone(action);
  const extra = detailText(details);
  return (
    <div className="flex gap-3 rounded-xl bg-app-bg px-3 py-2">
      <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${TONE_DOT[tone]}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-semibold">{ACTION_TEXT[action] ?? action}</span>
          {company && <span className="text-xs text-app-text-muted">{company}</span>}
          <span className="ml-auto text-[11px] text-app-text-muted tabular-nums">{when(at)}</span>
        </div>
        {extra && <p className="text-xs text-app-text-muted break-words">{extra}</p>}
      </div>
    </div>
  );
}

// ============================================================================================
// Plans and prices
// ============================================================================================
function PlansSection({ plans, modules, reload }: { plans: PlanRow[]; modules: PlanModule[]; reload: () => void }) {
  const { call, busy } = useCall();
  const [edit, setEdit] = useState<Record<string, Record<string, number | null>>>({});
  const val = (p: PlanRow, k: keyof PlanRow) => (edit[p.code]?.[k as string] !== undefined ? edit[p.code][k as string] : (p[k] as number | null));
  const set = (code: string, k: string, v: number | null) => setEdit((e) => ({ ...e, [code]: { ...e[code], [k]: v } }));

  const savePlan = async (p: PlanRow) => {
    const done = await call('platform_update_plan_prices', {
      p_plan_code: p.code,
      p_monthly: val(p, 'monthly_price'),
      p_annual: val(p, 'annual_price'),
      p_one_time: val(p, 'one_time_price'),
      p_setup_fee: val(p, 'setup_fee') ?? 0,
    }, `${p.name} prices saved.`);
    if (done) reload();
  };

  const setSuggested = async (p: PlanRow, on: boolean) => {
    const done = await call('platform_set_suggested_plan', { p_plan_code: on ? p.code : null },
      on ? `${p.name} is now the suggested plan.` : 'No plan is suggested.');
    if (done) reload();
  };

  const [tab, setTab] = useState<'plans' | 'addons'>('plans');
  const priced = plans.filter((p) => p.kind !== 'trial');
  const ordered = [...priced.filter((p) => p.kind !== 'perpetual'), ...priced.filter((p) => p.kind === 'perpetual')];
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'plans', label: 'Plan prices' }, { id: 'addons', label: 'Pricing maths' }]} />
      <Note tone="info">The plans page and the in-app plan chooser read these. Empty = "ask us".</Note>
      {tab === 'plans' && (
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {ordered.map((p) => (
        <div key={p.code} className={`${card} space-y-3 flex flex-col ${p.kind === 'perpetual' ? 'md:col-span-2 xl:col-span-3 ring-amber-500/40' : ''}`}>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm">{p.name}</span>
            {!p.is_public && <span className="text-[11px] text-app-text-muted">hidden</span>}
            <span className="ml-auto text-[11px] text-app-text-muted">{p.max_branches} branches   {p.max_staff} staff</span>
          </div>
          <div className="grid grid-cols-2 gap-3 flex-1">
            {p.kind === 'perpetual' ? (
              <Field label="One payment">
                <NumberInput prefix="KSh" value={val(p, 'one_time_price')} onChange={(v) => set(p.code, 'one_time_price', v)} decimals={0} min={0} />
              </Field>
            ) : (
              <>
                <Field label="A month">
                  <NumberInput prefix="KSh" value={val(p, 'monthly_price')} onChange={(v) => set(p.code, 'monthly_price', v)} decimals={0} min={0} />
                </Field>
                <Field label="A year">
                  <NumberInput prefix="KSh" value={val(p, 'annual_price')} onChange={(v) => set(p.code, 'annual_price', v)} decimals={0} min={0} />
                </Field>
              </>
            )}
            <Field label="Set-up fee">
              <NumberInput prefix="KSh" value={val(p, 'setup_fee')} onChange={(v) => set(p.code, 'setup_fee', v)} decimals={0} min={0} />
            </Field>
          </div>
          {p.kind === 'subscription' && (
            <Switch checked={!!p.suggested} disabled={busy} onChange={(on) => setSuggested(p, on)}
              label="Suggested on the plans page" description="Marked on denso.co.ke with the main button. One plan at most." />
          )}
          <ActionBar>
            <ConfirmButton tone="save" label={`Save ${p.name}`} disabled={busy} question={`Change ${p.name} prices?`}
              details="New prices show on the plans page at once. Companies already paying keep their agreed price." onConfirm={() => savePlan(p)} />
          </ActionBar>
        </div>
      ))}
      </div>
      )}
      {tab === 'addons' && <ConsolePricingMaths plans={plans} modules={modules} reload={reload} />}
    </div>
  );
}

// ============================================================================================
// Costs paid to others
// ============================================================================================
interface CostRow {
  id?: string;
  provider: string;
  item: string;
  basis: string;
  amount: number | null;
  max_amount: number | null;
  needs: string | null;
  note: string | null;
  checked_on: string | null;
  active: boolean;
  sort: number;
}
const BASIS: Array<[string, string]> = [
  ['percent_mpesa', '% of M-Pesa sales'],
  ['percent_card', '% of card sales'],
  ['per_sms', 'Per SMS'],
  ['per_month', 'Each month'],
  ['per_year', 'Each year'],
  ['free', 'Free'],
];

function CostsSection({ modules }: { modules: PlanModule[] }) {
  const { call, busy } = useCall();
  const [rows, setRows] = useState<CostRow[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await getSupabase().from('provider_cost_estimates').select('*').order('sort');
    setRows((data as CostRow[]) ?? []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const patch = (i: number, p: Partial<CostRow>) => setRows((r) => r && r.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const save = async (r: CostRow) => {
    const done = await call('platform_save_cost_estimate', { p_row: r }, 'Saved.');
    if (done) load();
  };
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-3">
      <p className="text-xs text-app-text-muted">
        What a business pays others (Safaricom, card company, SMS, domain). Shown as estimates on the plan page. Set "checked on" when you have checked a figure.
      </p>
      {rows?.map((r, i) => (
        <div key={r.id ?? `new-${i}`} className={`${card} space-y-3`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Who charges it"><TextInput value={r.provider} onChange={(e) => patch(i, { provider: e.target.value })} /></Field>
            <Field label="What for"><TextInput value={r.item} onChange={(e) => patch(i, { item: e.target.value })} /></Field>
          </div>
          <Field label="Charged" group>
            <div className="flex flex-wrap gap-1.5">
              {BASIS.map(([id, label]) => (
                <button key={id} type="button" onClick={() => patch(i, { basis: id })}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold ring-1 ${r.basis === id ? 'bg-amber-500 text-slate-950 ring-amber-500' : 'bg-app-bg ring-app-border'}`}>
                  {label}
                </button>
              ))}
            </div>
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={r.basis.startsWith('percent') ? 'Percent' : 'Amount (KSh)'}>
              <NumberInput value={r.amount} onChange={(v) => patch(i, { amount: v })} min={0} />
            </Field>
            {r.basis.startsWith('percent') && (
              <Field label="Most per payment (KSh)">
                <NumberInput value={r.max_amount} onChange={(v) => patch(i, { max_amount: v })} min={0} />
              </Field>
            )}
            <Field label="Checked on">
              <DateTimeInput withTime={false} value={r.checked_on} onChange={(v) => patch(i, { checked_on: v ? v.slice(0, 10) : null })} />
            </Field>
          </div>
          <Field label="Only with module" group>
            <div className="flex flex-wrap gap-1.5">
              {[{ key: '', name: 'Every business' }, ...modules].map((m) => (
                <button key={m.key} type="button" onClick={() => patch(i, { needs: m.key || null })}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold ring-1 ${(r.needs ?? '') === m.key ? 'bg-amber-500 text-slate-950 ring-amber-500' : 'bg-app-bg ring-app-border'}`}>
                  {m.name}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Note"><TextInput value={r.note ?? ''} onChange={(e) => patch(i, { note: e.target.value })} /></Field>
          <div className="flex flex-wrap items-center gap-3">
            <Switch checked={r.active} onChange={(v) => patch(i, { active: v })} label="Shown" />
            <button type="button" disabled={busy || !r.provider.trim() || !r.item.trim()} className={btnQuiet} onClick={() => save(r)}>Save</button>
            {!r.checked_on && <span className="text-[11px] text-amber-600">Not checked yet</span>}
          </div>
        </div>
      ))}
      <button
        type="button"
        className={btnQuiet}
        onClick={() => setRows((r) => [...(r ?? []), { provider: '', item: '', basis: 'per_month', amount: 0, max_amount: null, needs: null, note: null, checked_on: today, active: true, sort: ((r?.length ?? 0) + 1) * 10 }])}
      >
        Add a cost
      </button>
    </div>
  );
}

// ============================================================================================
// Platform settings
// ============================================================================================
interface PlatformSettings {
  platform_name: string | null;
  platform_domain: string | null;
  app_url: string | null;
  custom_domain_target: string | null;
  trial_enabled: boolean;
  trial_days: number;
  grace_days: number;
  read_only_days: number;
  vat_percent: number;
  payment_instructions: string | null;
  terms_url: string | null;
  contact_text: string | null;
  /** Old platform domains: every address on them forwards to the same one on the platform domain (20261226001). */
  legacy_platform_domains: string[];
  google_site_verification: string | null;
  bing_site_verification: string | null;
  directory_enabled: boolean;
}

function SettingsSection() {
  const { call, busy } = useCall();
  const [s, setS] = useState<PlatformSettings | null>(null);
  const [tab, setTab] = useState<'name' | 'trial' | 'pay' | 'find'>('name');
  useEffect(() => {
    getSupabase().from('platform_settings').select('*').maybeSingle().then(({ data }) => setS(data as PlatformSettings));
  }, []);
  if (!s) return <Loader />;
  const put = (p: Partial<PlatformSettings>) => setS({ ...s, ...p });
  const text = (k: keyof PlatformSettings) => ({ value: (s[k] as string | null) ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement>) => put({ [k]: e.target.value } as Partial<PlatformSettings>) });

  const save = async () => {
    const r = await call<PlatformSettings>('platform_update_settings', {
      p_settings: {
        platform_name: s.platform_name ?? '', platform_domain: s.platform_domain ?? '', app_url: s.app_url ?? '',
        custom_domain_target: s.custom_domain_target ?? '', trial_enabled: s.trial_enabled, trial_days: s.trial_days,
        grace_days: s.grace_days, read_only_days: s.read_only_days, vat_percent: s.vat_percent,
        payment_instructions: s.payment_instructions ?? '', terms_url: s.terms_url ?? '', contact_text: s.contact_text ?? '',
        legacy_platform_domains: s.legacy_platform_domains ?? [], google_site_verification: s.google_site_verification ?? '',
        bing_site_verification: s.bing_site_verification ?? '', directory_enabled: !!s.directory_enabled,
      },
    }, 'Settings saved.');
    if (r) setS(r);
  };

  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'name', label: 'Name & addresses' }, { id: 'trial', label: 'Trial & unpaid' }, { id: 'pay', label: 'Paying' }, { id: 'find', label: 'Get found' }]} />
      {tab === 'name' && (
      <div className={`${card} space-y-3`}>
        <h4 className="font-semibold text-sm">Name and addresses</h4>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Platform name" hint='In "Powered by" and on the plans page'><TextInput {...text('platform_name')} /></Field>
          <Field label="Platform domain" hint="Shops are at name.<domain>; the plans page is at the domain itself"><TextInput {...text('platform_domain')} placeholder="example.com" /></Field>
          <Field label="App address" hint="Where the plans page sends people to sign up"><TextInput {...text('app_url')} placeholder="https://app.example.com" /></Field>
          <Field label="Own-domain target" hint="The CNAME shops point their own domain to"><TextInput {...text('custom_domain_target')} placeholder="customers.example.com" /></Field>
        </div>
        <Field label="Old platform domains" hint="Comma list. Every address on them forwards (301) to the same one on the platform domain, e.g. kitchen.<old> to kitchen.<domain>. Keep them in Cloudflare until search engines have moved.">
          <TextInput
            value={(s.legacy_platform_domains ?? []).join(', ')}
            onChange={(e) => put({ legacy_platform_domains: e.target.value.split(',').map((d) => d.trim()).filter(Boolean) })}
            placeholder="old-domain.co.ke"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Google verification code" hint="Search Console, HTML tag method: the content value only. On the platform's own pages."><TextInput {...text('google_site_verification')} /></Field>
          <Field label="Bing verification code" hint="Bing Webmaster Tools, msvalidate.01 content value"><TextInput {...text('bing_site_verification')} /></Field>
        </div>
        <Switch
          checked={!!s.directory_enabled}
          onChange={(v) => put({ directory_enabled: v })}
          label="Shop directory at /shops"
          description="Lists only shops that said yes in Website > Search engines, with a link to each one's own website."
        />
        {s.platform_domain && (
          <a href={`https://${s.platform_domain}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
            Open the plans page <ExternalLink size={11} aria-hidden />
          </a>
        )}
      </div>
      )}
      {tab === 'trial' && (
      <div className={`${card} space-y-3`}>
        <h4 className="font-semibold text-sm">Trial and unpaid companies</h4>
        <Switch checked={s.trial_enabled} onChange={(v) => put({ trial_enabled: v })} label="Free trial open" description="Off: new companies must pay, or ask and wait for your approval." />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Trial days"><NumberInput value={s.trial_days} onChange={(v) => put({ trial_days: v ?? 14 })} decimals={0} min={1} max={90} /></Field>
          <Field label="Grace days" hint="Unpaid, still working"><NumberInput value={s.grace_days} onChange={(v) => put({ grace_days: v ?? 0 })} decimals={0} min={0} max={60} /></Field>
          <Field label="Read-only days" hint="Then suspended"><NumberInput value={s.read_only_days} onChange={(v) => put({ read_only_days: v ?? 0 })} decimals={0} min={0} max={365} /></Field>
        </div>
      </div>
      )}
      {tab === 'pay' && (
      <div className={`${card} space-y-3`}>
        <h4 className="font-semibold text-sm">Paying</h4>
        <Field label="VAT on our prices (%)" className="max-w-[10rem]"><NumberInput value={s.vat_percent} onChange={(v) => put({ vat_percent: v ?? 0 })} min={0} max={50} /></Field>
        <Field label="How to pay us" hint="Shown when someone picks a plan, e.g. the till number">
          <textarea
            value={s.payment_instructions ?? ''}
            onChange={(e) => put({ payment_instructions: e.target.value })}
            maxLength={1000}
            rows={3}
            className="w-full rounded-xl border border-app-border bg-app-bg px-3 py-2 text-sm text-app-text"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Terms and conditions link"><TextInput {...text('terms_url')} placeholder="https://..." /></Field>
          <Field label="Contact us text"><TextInput {...text('contact_text')} placeholder="Call 07..." /></Field>
        </div>
      </div>
      )}
      {tab === 'find' && <PlatformGetFound />}
      {tab !== 'find' && (
      <ActionBar left="One save covers all three tabs.">
        <ConfirmButton tone="save" label="Save settings" disabled={busy} question="Save platform settings?" details="These apply to every company and the plans page at once." onConfirm={save} />
      </ActionBar>
      )}
    </div>
  );
}

// ============================================================================================
// AI
// ============================================================================================
// ============================================================================================
// Activity
// ============================================================================================
// ============================================================================================
// Support: only branches whose Owner allowed it, only until the time they chose
// ============================================================================================
interface SupportRow {
  business_id: string;
  branch: string;
  company: string;
  until: string;
  reason: string | null;
  allowed_by: string;
  allowed_at: string;
}

function SupportSection() {
  const { call, busy } = useCall();
  const [rows, setRows] = useState<SupportRow[] | null>(null);
  useEffect(() => {
    call<SupportRow[]>('platform_support_list').then((d) => setRows(d ?? []));
  }, [call]);

  const open = async (r: SupportRow) => {
    const done = await call('platform_support_open', { p_business_id: r.business_id });
    if (!done) return;
    await openAsSupport(r.business_id);
    setConsoleOpen(false);
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-app-text-muted">
        You can open a branch only while its owner allows it (Business and branches, Platform support). Inside, you can set up
        products, stock, customers, suppliers and settings. You can't sell, take payments, or change the plan or staff, and
        everything you change shows in their activity log as platform support.
      </p>
      {!rows ? (
        <Loader />
      ) : !rows.length ? (
        <p className={`${card} text-sm text-app-text-muted`}>No owner has allowed support right now.</p>
      ) : (
        rows.map((r) => (
          <div key={r.business_id} className={`${card} flex flex-wrap items-center gap-3`}>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate">{r.company}   {r.branch}</p>
              <p className="text-[11px] text-app-text-muted">
                Allowed by {r.allowed_by} until {when(r.until)}{r.reason ? `   "${r.reason}"` : ''}
              </p>
            </div>
            <button type="button" disabled={busy} onClick={() => open(r)} className={btnMain}>
              Open branch
            </button>
          </div>
        ))
      )}
    </div>
  );
}

function ActivitySection() {
  const [rows, setRows] = useState<Array<{ id: number; action: string; details: Record<string, unknown>; created_at: string; tenant_id: string | null }> | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | 'danger' | 'success' | 'warn' | 'info'>('all');
  useEffect(() => {
    getSupabase().from('platform_audit').select('*').order('created_at', { ascending: false }).limit(500)
      .then(({ data }) => setRows((data as any[]) ?? []));
    getSupabase().rpc('platform_tenants').then(({ data }) =>
      setNames(Object.fromEntries(((data as any[]) ?? []).map((t) => [t.tenant_id, t.name]))));
  }, []);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => (kind === 'all' || actionTone(r.action) === kind)
      && (!t || `${ACTION_TEXT[r.action] ?? r.action} ${names[r.tenant_id ?? ''] ?? ''} ${JSON.stringify(r.details ?? {})}`.toLowerCase().includes(t)));
  }, [rows, q, kind, names]);
  if (!rows) return <Loader />;
  return (
    <div className="space-y-3">
      <SearchInput value={q} onChange={setQ} placeholder="Search by company, action or detail" />
      <Segmented size="sm" value={kind} onChange={(v) => setKind(v as typeof kind)} options={[
        { id: 'all', label: 'All' }, { id: 'danger', label: 'Stops & voids' }, { id: 'success', label: 'Money & approvals' },
        { id: 'warn', label: 'Requests & changes' }, { id: 'info', label: 'Settings' },
      ]} />
      <p className="text-xs text-app-text-muted">{shown.length} of {rows.length} entries (latest 500)</p>
      <div className="space-y-1.5">
        {shown.length === 0 && <p className="text-sm text-app-text-muted">Nothing matches.</p>}
        {shown.map((r) => <LogRow key={r.id} action={r.action} details={r.details} at={r.created_at} company={r.tenant_id ? names[r.tenant_id] : undefined} />)}
      </div>
    </div>
  );
}

// ============================================================================================
// The console
// ============================================================================================
export default function PlatformConsoleView({ themeMode, onToggleTheme, onClose, isNavVisible = true }: {
  themeMode: 'light' | 'dark';
  onToggleTheme: () => void;
  /** Back to the business (or the branch chooser / start screen). */
  onClose: () => void;
  /** Phones: the bottom bar shows (hidden while scrolling down or typing), as on the business screens. */
  isNavVisible?: boolean;
}) {
  // An email's "Open the payment" button lands on Payments to approve, with that payment marked.
  const [target] = useState(() => consumeConsoleTarget());
  const [section, setSection] = useState<Section>(() => (target?.section === 'approvals' ? 'approvals' : 'home'));
  // Phones: More opens the same sheet as the business screens (MoreSheet).
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreQuery, setMoreQuery] = useState('');
  useOverlay(moreOpen, () => setMoreOpen(false), 'bottom-sheet');
  const [companyOpenId, setCompanyOpenId] = useState<string | null>(null);
  const scroller = useRef<HTMLElement>(null);
  const setShowNav = useUiStore((s) => s.setShowNav);
  const go = (id: Section) => {
    setSection(id);
    setMoreOpen(false);
  };
  // A new screen starts at its top with the bar showing, as on the business screens.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
    setShowNav(true);
  }, [section, setShowNav]);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [modules, setModules] = useState<PlanModule[]>([]);
  const user = useAuthStore((s) => s.currentUser);
  const logout = useAuthStore((s) => s.logout);

  const loadCatalogue = useCallback(async () => {
    const supabase = getSupabase();
    const [p, m] = await Promise.all([
      supabase.from('plans').select('*').order('sort'),
      supabase.from('plan_modules').select('*').order('sort'),
    ]);
    if (p.data) setPlans(p.data as PlanRow[]);
    if (m.data) setModules(m.data as PlanModule[]);
  }, []);
  useEffect(() => {
    loadCatalogue();
  }, [loadCatalogue]);

  // What is waiting, shown on the bar, the More pills and each screen's row so nothing hides
  // behind a tap. A count that can't be read (offline, older server) stays off, never wrong.
  const [waiting, setWaiting] = useState<Partial<Record<Section, number>>>({});
  const loadWaiting = useCallback(async () => {
    const sb = getSupabase();
    const [r, m, w, msg, probs, mail] = await Promise.allSettled([
      sb.rpc('platform_requests', { p_include_decided: false }),
      sb.from('module_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      sb.rpc('platform_waiting'),
      sb.from('support_messages').select('id', { count: 'exact', head: true }).eq('from_platform', false).is('read_at', null),
      sb.rpc('get_problem_reports', { p_business_id: null, p_status: 'open' }),
      loadUnreadCount(null),
    ]);
    const ok = <T,>(x: PromiseSettledResult<T>) => (x.status === 'fulfilled' ? x.value : null);
    const req = ok(r)?.data as Array<{ status: string }> | null;
    const way = ok(w)?.data;
    const reports = ok(probs)?.data;
    setWaiting({
      requests: (req ?? []).filter((x) => x.status === 'pending').length,
      modules: ok(m)?.count ?? 0,
      approvals: Array.isArray(way) ? way.length : 0,
      messages: ok(msg)?.count ?? 0,
      problems: Array.isArray(reports) ? reports.length : 0,
      email: Number(ok(mail)) || 0,
    });
  }, []);
  useEffect(() => {
    void loadWaiting();
  }, [section, loadWaiting]);

  // Pull down from the top: every count and the open screen load again.
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(async () => {
    setRefreshKey((k) => k + 1);
    await Promise.all([loadWaiting(), loadCatalogue()]);
  }, [loadWaiting, loadCatalogue]);

  // Laptops: the side list holds every screen, grouped. Phones: the bottom bar holds the busiest
  // screens and More holds the rest, as on the business screens.
  const wide = useMediaQuery(WIDE_SCREEN);
  const sections = useMemo<NavSection<string>[]>(() => SECTIONS.map((x) => ({ ...x, badge: waiting[x.id] || undefined })), [waiting]);
  const onBar = BAR.some((b) => b.id === section);
  const moreItems = useMemo<MoreItem[]>(
    () => SECTIONS.filter((x) => !BAR.some((b) => b.id === x.id)).map((x) => ({
      id: x.id,
      title: x.label,
      description: x.description,
      icon: x.icon,
      group: x.group ?? 'You',
      keywords: x.keywords?.split(' '),
      count: waiting[x.id] ?? 0,
      picture: x.id === 'profile' ? user?.avatar || undefined : undefined,
    })),
    [waiting, user?.avatar],
  );
  const moreCount = moreItems.reduce((n, x) => n + (x.count ?? 0), 0);
  const avatar = user?.avatar
    || "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='%23f59e0b'%3E%3Ccircle cx='50' cy='35' r='20'/%3E%3Cpath d='M20,80 C20,60 80,60 80,80'/%3E%3C/svg%3E";

  const body = (() => {
    switch (section) {
      case 'home': return <ConsoleHome onOpen={go} />;
      case 'requests': return <RequestsSection />;
      case 'approvals': return <ApprovalsSection focusId={target?.payment} />;
      case 'ledger': return <LedgerSection />;
      case 'modules': return <ModuleRequests />;
      case 'messages': return <SupportMessages />;
      case 'problems': return <ProblemReports />;
      case 'companies': return <CompaniesSection plans={plans} modules={modules} openId={companyOpenId} onOpened={() => setCompanyOpenId(null)} />;
      case 'money': return <ConsoleMoney onOpenCompany={(id) => { setCompanyOpenId(id); go('companies'); }} />;
      case 'running_costs': return <RunningCostsSection />;
      case 'support': return <SupportSection />;
      case 'plans': return <PlansSection plans={plans} modules={modules} reload={loadCatalogue} />;
      case 'costs': return <CostsSection modules={modules} />;
      case 'settings': return <SettingsSection />;
      case 'email': return <EmailWorkspace businessId={null} canEdit embedded />;
      case 'ai': return <AiSection />;
      case 'activity': return <ActivitySection />;
      case 'profile': return <ConsoleProfile onOpenAdmins={() => go('admins')} />;
      case 'admins': return <AdminsSection />;
      case 'backups': return <ConsoleBackups />;
      case 'maintenance': return <ConsoleMaintenance />;
      case 'about': return <AboutView />;
    }
  })();
  const current = SECTIONS.find((x) => x.id === section);

  return (
    <div className="flex-1 h-full min-h-0 bg-app-bg text-app-text flex flex-col overflow-hidden">
      <header className="app-header shrink-0 z-20 bg-app-card/95 backdrop-blur border-b border-app-border px-[2px] pb-2.5" style={{ paddingTop: 'calc(0.625rem + var(--inset-top))' }}>
        <div className="flex items-center gap-3">
          <button type="button" onClick={onClose} className="p-2 -ml-2 rounded-lg text-app-text-muted hover:bg-app-bg cursor-pointer" aria-label="Leave the console" title="Leave the console">
            <ArrowLeft size={18} />
          </button>
          <button type="button" onClick={() => go('profile')} className="min-w-0 flex-1 text-left cursor-pointer" title="My profile" aria-label="Open my profile">
            <p className="text-sm font-semibold truncate">{wide ? 'Platform console' : (current?.label ?? 'Platform console')}</p>
            <p className="text-[11px] text-app-text-muted truncate">{wide ? `${user?.name ?? ''}   platform admin` : `Platform console   ${current?.group ?? ''}`}</p>
          </button>
          <button type="button" onClick={onToggleTheme} className="p-2 rounded-lg text-app-text-muted hover:bg-app-bg cursor-pointer" aria-label="Light or dark">{themeMode === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
          <button type="button" onClick={() => void logout()} className="p-2 rounded-lg text-app-text-muted hover:bg-app-bg cursor-pointer" aria-label="Sign out" title="Sign out"><LogOut size={18} /></button>
        </div>
      </header>
      <PullToRefresh onRefresh={refresh} className="app-viewport flex-1 min-h-0 relative overflow-hidden">
        <main ref={scroller} className="h-full w-full overflow-y-auto overscroll-contain px-[2px] pt-[2px] pb-nav">
          <SectionNav<string>
            sections={sections}
            active={section}
            compact={wide}
            phoneList={false}
            onSelect={(id) => go(id as Section)}
            searchPlaceholder="Search the console"
            collapseKey="kkm_console_nav_collapsed"
            navClassName="md:max-h-[calc(100dvh-var(--inset-top)-var(--inset-bottom)-5rem)] md:overflow-y-auto md:overscroll-contain"
          >
            <React.Fragment key={refreshKey}>{body}</React.Fragment>
          </SectionNav>
        </main>
      </PullToRefresh>
      {/* Phones: the same floating bottom bar as the business screens; slides away while
          scrolling down and comes back on scrolling up (useBottomNavBehaviour). */}
      <motion.nav
        aria-label="Console"
        initial={{ y: 0, opacity: 1 }}
        animate={{
          y: isNavVisible ? 0 : '160%',
          scale: isNavVisible ? 1 : NAV_HIDDEN_SCALE,
          opacity: isNavVisible ? 1 : 0,
          pointerEvents: isNavVisible ? 'auto' : 'none',
        }}
        transition={NAV_TRANSITION(isNavVisible)}
        style={{
          bottom: 'calc(var(--mobile-nav-gap) + var(--inset-bottom))',
          left: 'calc(var(--mobile-edge) + var(--inset-left))',
          right: 'calc(var(--mobile-edge) + var(--inset-right))',
          height: 'var(--mobile-nav-height)',
        }}
        className="fixed mx-auto max-w-lg md:hidden bg-slate-900/95 dark:bg-slate-100/95 backdrop-blur-md border border-slate-800/80 dark:border-white/70 flex items-center justify-around z-30 shadow-xl rounded-2xl select-none px-1 min-[380px]:px-2 gap-0.5"
      >
        {BAR.map((t) => {
          const Icon = t.icon;
          const isMore = t.id === 'more';
          const active = isMore ? moreOpen || !onBar : section === t.id;
          const count = isMore ? moreCount : waiting[t.id as Section] ?? 0;
          return (
            <button
              key={t.id}
              type="button"
              aria-label={t.label}
              aria-expanded={isMore ? moreOpen : undefined}
              aria-current={!isMore && active ? 'page' : undefined}
              onClick={() => { if (isMore) { setMoreOpen((v) => !v); } else { go(t.id as Section); } }}
              className={`relative flex flex-col items-center justify-center flex-1 min-w-0 h-full cursor-pointer transition-colors ${
                active ? 'text-amber-400 dark:text-amber-600 font-bold' : 'text-slate-400 hover:text-slate-200 dark:text-slate-500 dark:hover:text-slate-800'
              }`}
            >
              <span className="relative flex items-center justify-center">
                <Icon size={18} />
                <CountBadge count={count} className="absolute -top-1.5 -right-2.5 z-20" label={isMore ? `${count} waiting in More` : undefined} />
              </span>
              <span className="nav-label text-[11px] mt-0.5 tracking-tight truncate max-w-full">{t.label}</span>
              {active && <span className="absolute bottom-1 w-6 h-0.5 bg-amber-500 rounded-full" />}
            </button>
          );
        })}
      </motion.nav>
      <MoreSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        items={moreItems}
        groups={GROUP_NAMES}
        activeId={section}
        onOpen={(id) => go(id as Section)}
        query={moreQuery}
        setQuery={setMoreQuery}
        person={{ name: user?.name ?? 'Platform admin', subtitle: 'Platform admin', picture: avatar, onOpen: () => go('profile') }}
        themeMode={themeMode}
        onToggleTheme={onToggleTheme}
        label="Console screens"
        idPrefix="console-more-"
      />
    </div>
  );
}
