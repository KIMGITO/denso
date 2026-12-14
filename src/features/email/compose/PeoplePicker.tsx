// Who gets the email. Workers of the open branch: everyone, by role, by name. Company owners (the
// platform): everyone, by plan, by status, by company. The database works out the people again when
// it is sent, so somebody who leaves before then gets nothing.
import { useMemo, useState } from 'react';
import { Segmented, type ChoiceOption } from '../../../components/shared/Choice';
import { Checkbox } from '../../../components/shared/Checkbox';
import { SearchInput } from '../../../components/shared/Input';
import { forPeople, type Audience, type Person } from '../../../services/emailBroadcasts';

type Mode = Audience['mode'];

const WORKER_MODES: ChoiceOption<Mode>[] = [{ id: 'all', label: 'Everyone' }, { id: 'roles', label: 'By role' }, { id: 'people', label: 'By name' }];
const OWNER_MODES: ChoiceOption<Mode>[] = [{ id: 'all', label: 'Everyone' }, { id: 'plans', label: 'Plan' }, { id: 'status', label: 'Status' }, { id: 'people', label: 'Company' }];
const STATUSES = [
  { id: 'trial', label: 'On trial' },
  { id: 'active', label: 'Active' },
  { id: 'ending', label: 'Ending within 7 days' },
  { id: 'suspended', label: 'Suspended or read-only' },
];
const START: Record<Mode, Audience> = {
  all: { mode: 'all' }, roles: { mode: 'roles', roles: [] }, plans: { mode: 'plans', plans: [] },
  status: { mode: 'status', status: [] }, people: { mode: 'people', ids: [] },
};

/** What is ticked, whatever the mode. */
const ticked = (a: Audience): string[] =>
  a.mode === 'roles' ? a.roles : a.mode === 'plans' ? a.plans : a.mode === 'status' ? a.status : a.mode === 'people' ? a.ids : [];
const withTicked = (mode: Mode, list: string[]): Audience =>
  mode === 'all' ? START.all : ({ mode, [mode === 'people' ? 'ids' : mode]: list } as Audience);

export function PeoplePicker({ owners, audience, everyone, plans, count, onChange }: {
  owners: boolean;
  audience: Audience;
  /** Everyone who could get it. */
  everyone: Person[];
  plans: { code: string; name: string }[];
  /** How many are chosen now; null while counting. */
  count: number | null;
  onChange: (a: Audience) => void;
}) {
  const [query, setQuery] = useState('');
  const chosen = ticked(audience);
  const toggle = (id: string, on: boolean) =>
    onChange(withTicked(audience.mode, on ? [...chosen, id] : chosen.filter((x) => x !== id)));

  const options = useMemo(() => {
    if (audience.mode === 'roles') {
      return [...new Set([...everyone.map((p) => p.detail), ...audience.roles])].sort().map((r) => ({ id: r, label: r, note: forPeople(everyone.filter((p) => p.detail === r).length) }));
    }
    if (audience.mode === 'plans') return plans.map((p) => ({ id: p.code, label: p.name, note: undefined }));
    if (audience.mode === 'status') return STATUSES.map((s) => ({ ...s, note: undefined }));
    if (audience.mode !== 'people') return [];
    const q = query.trim().toLowerCase();
    return everyone
      .filter((p) => !q || `${p.name} ${p.detail} ${p.email ?? ''}`.toLowerCase().includes(q))
      .map((p) => ({ id: p.id, label: owners ? p.detail : p.name, note: p.email ? `${owners ? p.name : p.detail}, ${p.email}` : 'No email address' }));
  }, [audience, everyone, plans, owners, query]);

  return (
    <div className="space-y-3 rounded-xl border border-app-border bg-app-card p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-app-text">{owners ? 'To company owners' : 'To workers'}</p>
        <p className="text-sm text-app-text-muted" aria-live="polite">{count === null ? 'Counting...' : forPeople(count)}</p>
      </div>
      <Segmented<Mode> ariaLabel="Who gets it" options={owners ? OWNER_MODES : WORKER_MODES} value={audience.mode} onChange={(m) => { setQuery(''); onChange(START[m]); }} />
      {audience.mode === 'people' && <SearchInput value={query} onChange={setQuery} placeholder={owners ? 'Search companies or owners' : 'Search workers'} size="sm" />}
      {audience.mode !== 'all' && (
        <div className="max-h-64 space-y-2.5 overflow-y-auto overscroll-contain">
          {options.map((o) => (
            <Checkbox key={o.id} label={o.label} description={o.note} checked={chosen.includes(o.id)} onChange={(on) => toggle(o.id, on)} />
          ))}
          {options.length === 0 && <p className="py-2 text-sm text-app-text-muted">Nobody matches.</p>}
        </div>
      )}
    </div>
  );
}

export default PeoplePicker;
