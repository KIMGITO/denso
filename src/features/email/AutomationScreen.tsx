// Automation: which automatic emails go, how long after the event, how often at most, and (for
// staff emails) to which roles. Emails people need to sign in or stay safe always go.
// Retries are the same for every email: 5 tries, waiting 2, 4, 8 and 16 minutes between them.
import React, { useMemo, useState } from 'react';
import { Switch } from '../../components/shared/Switch';
import { Checkbox } from '../../components/shared/Checkbox';
import { NumberInput, Field } from '../../components/shared/Input';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { cardClass, primaryClass, ScreenHeading } from '../marketing/shared';
import { saveEmailAutomation, type EmailKindInfo } from '../../services/emailAdmin';
import { CATEGORY_LABELS, STAFF_ROLES } from './labels';

interface Draft {
  enabled: boolean;
  delayMinutes: number;
  cooldownHours: number;
  roles: string[] | null;
}

/** A week, the longest delay; a month, the longest gap between repeats (the database's limits). */
const MAX_DELAY_MINUTES = 10080;
const MAX_COOLDOWN_HOURS = 720;

const draftOf = (k: EmailKindInfo): Draft => ({
  enabled: k.enabled, delayMinutes: k.delayMinutes, cooldownHours: k.cooldownHours, roles: k.roles,
});

function Row({ info, businessId, canEdit, onSaved }: { info: EmailKindInfo; businessId: string | null; canEdit: boolean; onSaved: () => void }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const [d, setD] = useState<Draft>(() => draftOf(info));
  const [saving, setSaving] = useState(false);
  const changed = JSON.stringify(d) !== JSON.stringify(draftOf(info));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((x) => ({ ...x, [key]: value }));
  const toggleRole = (role: string, on: boolean) => {
    const now = new Set(d.roles ?? []);
    if (on) now.add(role); else now.delete(role);
    set('roles', [...now]);
  };

  const save = async () => {
    setSaving(true);
    try {
      await saveEmailAutomation(businessId, info.kind, d);
      showToast('Email', `"${info.label}" ${d.enabled ? 'is on' : 'is off'}.`, undefined, 'success');
      onSaved();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not save.'), undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="space-y-3 px-4 py-3">
      <Switch
        checked={info.mandatory || d.enabled}
        disabled={!canEdit || info.mandatory}
        onChange={(v) => set('enabled', v)}
        label={<span className="font-semibold">{info.label}</span>}
        description={info.mandatory ? `${info.trigger} Always sent: people need it to sign in or keep their account safe.` : `${info.trigger} To: ${info.recipient}.`}
      />
      {!info.mandatory && (info.mandatory || d.enabled) && (
        <div className="grid gap-3 pl-0 sm:grid-cols-2 sm:pl-14">
          <Field label="Wait before sending" hint="Minutes after the event. 0 sends straight away.">
            <NumberInput value={d.delayMinutes} decimals={0} min={0} max={MAX_DELAY_MINUTES} disabled={!canEdit}
              onChange={(v) => set('delayMinutes', v ?? 0)} suffix="min" />
          </Field>
          <Field label="At most once every" hint="Hours. The same email to the same person isn't repeated sooner. 0 = no limit.">
            <NumberInput value={d.cooldownHours} decimals={0} min={0} max={MAX_COOLDOWN_HOURS} disabled={!canEdit}
              onChange={(v) => set('cooldownHours', v ?? 0)} suffix="h" />
          </Field>
          {info.defaultRoles && (
            <Field group label="Who gets it" className="sm:col-span-2">
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {STAFF_ROLES.map((role) => (
                  <Checkbox key={role} label={role} disabled={!canEdit} checked={(d.roles ?? []).includes(role)}
                    onChange={(on) => toggleRole(role, on)} />
                ))}
              </div>
            </Field>
          )}
        </div>
      )}
      {canEdit && changed && (
        <div className="sm:pl-14">
          <button type="button" className={primaryClass} disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save'}</button>
        </div>
      )}
    </li>
  );
}

export default function AutomationScreen({ businessId, kinds, canEdit, onSaved }: {
  businessId: string | null;
  kinds: EmailKindInfo[];
  canEdit: boolean;
  onSaved: () => void;
}) {
  const groups = useMemo(() => [...new Set(kinds.map((k) => k.category))].map((c) => ({ category: c, items: kinds.filter((k) => k.category === c) })), [kinds]);
  return (
    <div className="space-y-4">
      <ScreenHeading title="Automation">
        Choose which emails go by themselves. Each one is sent only after the event is saved (a sale, a payment
        confirmed by M-Pesa, an invitation), never from a button alone. A failed email is tried 5 times over about half an hour.
      </ScreenHeading>
      {groups.map((g) => (
        <section key={g.category} className={`${cardClass} !p-0`}>
          <h3 className="border-b border-app-border px-4 py-2.5 text-sm font-semibold text-app-text">{CATEGORY_LABELS[g.category]}</h3>
          <ul className="divide-y divide-app-border">
            {g.items.map((k) => (
              <Row key={`${k.kind}:${k.enabled}:${k.delayMinutes}:${k.cooldownHours}:${(k.roles ?? []).join()}`} info={k} businessId={businessId} canEdit={canEdit} onSaved={onSaved} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
