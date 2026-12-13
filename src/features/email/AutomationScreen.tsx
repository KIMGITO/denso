// Automation: which automatic emails go, how long after the event, how often at most, and (for
// staff emails) to which roles. Emails people need to sign in or stay safe always go.
// One tab per group; edits are kept while you move between tabs and saved together.
// Retries are the same for every email: 5 tries, waiting 2, 4, 8 and 16 minutes between them.
import { useEffect, useMemo, useState } from 'react';
import { Switch } from '../../components/shared/Switch';
import { RoleCheckboxes } from '../../components/shared/RoleCheckboxes';
import { NumberInput, Field } from '../../components/shared/Input';
import { FilterChips } from '../../components/shared/Choice';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { cardClass, primaryClass, ScreenHeading, secondaryClass } from '../marketing/shared';
import { saveEmailAutomation, type EmailCategory, type EmailKindInfo } from '../../services/emailAdmin';
import { CATEGORY_LABELS } from './labels';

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

const sameDraft = (a: Draft, b: Draft) =>
  a.enabled === b.enabled && a.delayMinutes === b.delayMinutes && a.cooldownHours === b.cooldownHours
  && [...(a.roles ?? [])].sort().join() === [...(b.roles ?? [])].sort().join();

function Row({ info, draft: d, canEdit, changed, onChange }: { info: EmailKindInfo; draft: Draft; canEdit: boolean; changed: boolean; onChange: (d: Draft) => void }) {
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => onChange({ ...d, [key]: value });

  return (
    <li className="space-y-3 px-4 py-3">
      <Switch
        checked={info.mandatory || d.enabled}
        disabled={!canEdit || info.mandatory}
        onChange={(v) => set('enabled', v)}
        label={<span className="font-semibold">{info.label}{changed && <span className="ml-2 text-xs font-medium text-amber-600 dark:text-amber-400">Not saved</span>}</span>}
        description={info.mandatory ? `${info.trigger} Always sent: needed to sign in.` : `${info.trigger} To: ${info.recipient}.`}
      />
      {!info.mandatory && d.enabled && (
        <div className="grid gap-3 pl-0 sm:grid-cols-2 sm:pl-14">
          <Field label="Wait before sending" hint="Minutes after the event. 0 sends straight away.">
            <NumberInput value={d.delayMinutes} decimals={0} min={0} max={MAX_DELAY_MINUTES} disabled={!canEdit}
              onChange={(v) => set('delayMinutes', v ?? 0)} suffix="min" />
          </Field>
          <Field label="At most once every" hint="Hours. Repeats are skipped. 0 = no limit.">
            <NumberInput value={d.cooldownHours} decimals={0} min={0} max={MAX_COOLDOWN_HOURS} disabled={!canEdit}
              onChange={(v) => set('cooldownHours', v ?? 0)} suffix="h" />
          </Field>
          {info.defaultRoles && (
            <Field group label="Who gets it" className="sm:col-span-2">
              <RoleCheckboxes value={d.roles ?? []} onChange={(roles) => set('roles', roles)} exclude={['Supplier']} disabled={!canEdit} />
            </Field>
          )}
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
  const showToast = useNotificationStore((s) => s.showToast);
  const categories = useMemo(() => [...new Set(kinds.map((k) => k.category))], [kinds]);
  const [picked, setPicked] = useState<EmailCategory | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);
  const category = picked && categories.includes(picked) ? picked : categories[0];
  const changed = kinds.filter((k) => drafts[k.kind] && !sameDraft(drafts[k.kind], draftOf(k)));

  // Once the reloaded list matches an edit, forget the edit.
  useEffect(() => {
    setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([kind, d]) => {
      const k = kinds.find((x) => x.kind === kind);
      return !!k && !sameDraft(d, draftOf(k));
    })));
  }, [kinds]);

  const save = async () => {
    setSaving(true);
    let saved = 0;
    try {
      for (const k of changed) {
        await saveEmailAutomation(businessId, k.kind, drafts[k.kind]);
        saved += 1;
      }
      showToast('Email', saved === 1 ? `"${changed[0].label}" saved.` : `${saved} emails saved.`, undefined, 'success');
    } catch (e) {
      showToast('Email', toUserMessage(e, `Could not save "${changed[saved].label}".`), undefined, 'error');
    } finally {
      setSaving(false);
      onSaved();
    }
  };

  return (
    <div className="space-y-4">
      <ScreenHeading title="Automation">
        Choose automatic emails. Failures retry 5 times.
      </ScreenHeading>
      <div className="sticky -top-4 z-10 -mx-4 space-y-2 border-b border-app-border bg-app-bg px-4 py-2 sm:-top-6 sm:-mx-6 sm:px-6">
        <FilterChips
          ariaLabel="Email group"
          value={category ?? 'account'}
          onChange={setPicked}
          options={categories.map((c) => ({ id: c, label: CATEGORY_LABELS[c], count: changed.filter((k) => k.category === c).length || undefined }))}
        />
        {canEdit && changed.length > 0 && (
          <div className="flex items-center justify-end gap-2">
            <span className="mr-auto text-xs text-app-text-muted">{changed.length} not saved</span>
            <button type="button" className={`${secondaryClass} !w-auto`} disabled={saving} onClick={() => setDrafts({})}>Undo</button>
            <button type="button" className={`${primaryClass} !w-auto`} disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save'}</button>
          </div>
        )}
      </div>
      <section className={`${cardClass} !p-0`}>
        <ul className="divide-y divide-app-border">
          {kinds.filter((k) => k.category === category).map((k) => (
            <Row
              key={k.kind}
              info={k}
              draft={drafts[k.kind] ?? draftOf(k)}
              canEdit={canEdit && !saving}
              changed={changed.includes(k)}
              onChange={(d) => setDrafts((all) => ({ ...all, [k.kind]: d }))}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}
