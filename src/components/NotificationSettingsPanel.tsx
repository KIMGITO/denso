// src/components/NotificationSettingsPanel.tsx
// What this person gets notified about, and how loudly (Sound, Quiet, Off), used by the
// Notifications page and Settings. Owners also set Sound or Quiet for everyone (20261231071).

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, Bike, ClipboardList, CalendarClock, CircleDollarSign, Megaphone, PackageSearch, ShieldCheck, ShoppingBag, Wallet, Lightbulb } from 'lucide-react';
import {
  NotificationPreferences, NotificationSettings, NotificationCategorySetting, PersonLevel, BusinessLevel,
} from '../services/notifications/notificationPreferences';
import { Segmented, type ChoiceOption } from './shared/Choice';
import { Switch } from './shared/Switch';
import { NotificationRepository } from '../services/notifications/notificationRepository';
import { useBusinessStore } from '../stores/businessStore';
import { useAppStore } from '../stores/appStore';
import { toUserMessage } from '../utils/userError';

const CATEGORY_DETAILS: Record<string, { label: string; description: string; icon: React.ReactNode }> = {
  stock: { label: 'Stock alerts', description: 'Low stock and branch transfers', icon: <PackageSearch size={15} /> },
  buying: { label: 'Buying', description: 'What to reorder, and bills due', icon: <ClipboardList size={15} /> },
  approvals: { label: 'Approvals', description: 'Purchases, transfers and bills to approve', icon: <ShieldCheck size={15} /> },
  sales: { label: 'Sales reports', description: 'Daily, weekly and monthly summaries', icon: <Wallet size={15} /> },
  debts: { label: 'Debt reminders', description: 'Customer debts that are due', icon: <CircleDollarSign size={15} /> },
  deliveries: { label: 'Deliveries', description: 'Assigned and completed deliveries', icon: <Bike size={15} /> },
  payments: { label: 'Payments', description: 'M-Pesa results and low cash balance', icon: <CircleDollarSign size={15} /> },
  online_store: { label: 'Online store', description: 'New website orders', icon: <ShoppingBag size={15} /> },
  schedules: { label: 'Schedule reminders', description: 'Your reminders and shift reminders', icon: <CalendarClock size={15} /> },
  unaccepted: { label: 'Alerts not accepted', description: 'Alerts nobody accepted in 15 minutes', icon: <BellRing size={15} /> },
  ai: { label: 'AI insights', description: 'Business suggestions and risk alerts', icon: <Lightbulb size={15} /> },
  announcements: { label: 'Announcements', description: 'Shift updates and messages from your business', icon: <Megaphone size={15} /> },
  account: { label: 'Account and security', description: 'Role invitations and account activity', icon: <ShieldCheck size={15} /> },
};

export default function NotificationSettingsPanel() {
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const { showToast } = useAppStore();
  const [settings, setSettings] = useState<NotificationSettings | null>(NotificationPreferences.get());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    setSettings(await NotificationPreferences.load(businessId));
    setLoading(false);
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (key: string, work: (id: string) => Promise<void>) => {
    if (!businessId) return;
    setSaving(key);
    try {
      await work(businessId);
      setSettings(NotificationPreferences.get());
      NotificationRepository.refresh();
    } catch (err) {
      showToast('Could not save', toUserMessage(err, 'Your setting did not change. Please try again.'), undefined, 'error');
    } finally {
      setSaving(null);
    }
  };

  if (!settings) {
    return (
      <div className="py-6 text-center text-xs text-app-text-muted">
        {loading ? 'Loading your settings…' : (
          <>
            <p>Your settings could not be loaded.</p>
            <button onClick={load} className="mt-2 font-bold text-amber-500 underline">Try again</button>
          </>
        )}
      </div>
    );
  }

  const pause = (paused: boolean) => save('all', (id) => NotificationPreferences.set(id, 'all', !paused));
  const setMine = (category: string, level: PersonLevel) =>
    save(category, (id) => NotificationPreferences.setMyLevel(id, category, level));
  const setEveryone = (type: string, level: BusinessLevel) =>
    save(`type:${type}`, (id) => NotificationPreferences.setBusinessLevel(id, type, level));

  // A person can't be louder than the business: Sound only if one of the group's types sounds.
  const loudest = (setting: NotificationCategorySetting): PersonLevel => {
    const levels = (settings.businessLevels ?? []).filter((b) => setting.types.includes(b.type));
    if (levels.length === 0 || levels.some((b) => b.rings || b.level === 'sound')) return 'sound';
    return 'quiet';
  };
  const mineOptions = (setting: NotificationCategorySetting): ChoiceOption<PersonLevel>[] => [
    { id: 'sound', label: 'Sound', disabled: loudest(setting) !== 'sound' },
    { id: 'quiet', label: 'Quiet' },
    ...(setting.locked ? [] : [{ id: 'off' as const, label: 'Off' }]),
  ];
  const everyoneOptions: ChoiceOption<BusinessLevel>[] = [
    { id: 'sound', label: 'Sound' },
    { id: 'quiet', label: 'Quiet' },
  ];

  return (
    <div className="flex flex-col gap-1">
      <div className="w-full flex items-center gap-3 px-3 py-3 rounded-2xl bg-app-bg">
        <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-amber-500/10 text-amber-500">
          {settings.paused ? <BellOff size={15} /> : <Bell size={15} />}
        </div>
        <Switch
          className="flex-1 min-w-0"
          checked={!settings.paused}
          disabled={saving !== null}
          onChange={(on) => pause(!on)}
          label={settings.paused ? 'Notifications paused' : 'Notifications on'}
          description={settings.paused ? 'You only get account and security alerts.' : 'Turn this off to pause everything below.'}
        />
      </div>

      <p className="px-3 pt-2 text-[11px] text-app-text-muted">For me. Quiet ones show in the list without a sound.</p>
      {settings.categories.map((setting) => {
        const details = CATEGORY_DETAILS[setting.category];
        const level = settings.paused && !setting.locked ? 'off' : NotificationPreferences.personLevel(setting);
        const capped: PersonLevel = level === 'sound' && loudest(setting) !== 'sound' ? 'quiet' : level;
        return (
          <div key={setting.category} className="w-full flex flex-wrap items-center gap-3 px-3 py-3 rounded-2xl">
            <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${capped !== 'off' ? 'bg-amber-500/10 text-amber-500' : 'bg-app-bg text-app-text-muted'}`}>
              {details?.icon ?? <Bell size={15} />}
            </div>
            <div className="flex-1 min-w-[8rem]">
              <span className="text-[13px] font-bold block">{details?.label ?? setting.category}</span>
              <span className="text-[10px] text-app-text-muted block">{details?.description}</span>
            </div>
            <Segmented
              size="sm"
              className="w-full sm:w-56"
              ariaLabel={details?.label ?? setting.category}
              options={mineOptions(setting).map((o) => ({ ...o, disabled: o.disabled || saving !== null || (settings.paused && !setting.locked) }))}
              value={capped}
              onChange={(v) => v !== capped && setMine(setting.category, v)}
            />
          </div>
        );
      })}

      {settings.canSetBusiness && (settings.businessLevels?.length ?? 0) > 0 && (
        <>
          <p className="px-3 pt-4 text-[11px] text-app-text-muted">For everyone here. People can make their own quieter, not louder.</p>
          {settings.businessLevels!.map((b) => (
            <div key={b.type} className="w-full flex flex-wrap items-center gap-3 px-3 py-2 rounded-2xl">
              <span className="flex-1 min-w-[8rem] text-[13px] font-bold">{b.type}</span>
              {b.rings ? (
                <span className="text-[11px] text-app-text-muted">Rings until accepted</span>
              ) : (
                <Segmented
                  size="sm"
                  className="w-full sm:w-40"
                  ariaLabel={b.type}
                  options={everyoneOptions.map((o) => ({ ...o, disabled: saving !== null }))}
                  value={b.level}
                  onChange={(v) => v !== b.level && setEveryone(b.type, v)}
                />
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
