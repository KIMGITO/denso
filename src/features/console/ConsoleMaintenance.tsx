// src/features/console/ConsoleMaintenance.tsx
// Platform Console > Maintenance (20261231026): plan a window for the whole platform or one company,
// start, extend, end or cancel it, and post a message about an unplanned problem.
// A planned window is announced at least 24 hours ahead (owners and staff are emailed, the app and
// shops show a notice); sooner is an emergency and needs a reason. During the window people can look
// but not save; payments and scheduled jobs keep running. The Console itself is never blocked.
// Design: docs/superpowers/specs/2026-12-10-backup-maintenance-export-design.md.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Wrench } from 'lucide-react';
import SearchableDropdown from '../../components/SearchableDropdown';
import { DateTimeInput, Field, NumberInput, TextInput } from '../../components/shared/Input';
import { Segmented } from '../../components/shared/Choice';
import { ConfirmButton, Note, btnQuiet, card, useCall, when } from './common';
import { Loader } from '@/src/components/shared/Loader';

interface Window {
  id: string; scope: 'platform' | 'company'; tenant_id: string | null; company: string | null;
  kind: 'planned' | 'emergency' | 'restore'; reason: string; emergency_reason: string | null;
  starts_at: string; minutes: number; expected_end_at: string; started_at: string | null; ended_at: string | null;
  cancelled_at: string | null; status: 'planned' | 'running' | 'ended' | 'cancelled'; notified: Record<string, string>;
}
interface Listing {
  windows: Window[]; companies: Array<{ id: string; name: string }>;
  incident: string | null; incident_since: string | null; pushed_at: string | null;
}

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
/** Suggested start hour (local): a quiet time for shops. */
const QUIET_HOUR = 22;
const DEFAULT_MINUTES = 60;
const DEFAULT_EXTRA_MINUTES = 30;
/** The database asks for at least this many characters in a reason. */
const MIN_REASON = 5;
const KIND_TEXT: Record<Window['kind'], string> = { planned: 'Planned', emergency: 'Emergency', restore: 'Restore (closed)' };
const STATUS_TEXT: Record<Window['status'], string> = { planned: 'Announced', running: 'Running', ended: 'Ended', cancelled: 'Cancelled' };

/** Tomorrow at 22:00 local, a quiet time and past the 24-hour notice. */
function defaultStart(): string {
  const d = new Date(Date.now() + DAY_MS);
  d.setHours(QUIET_HOUR, 0, 0, 0);
  if (d.getTime() - Date.now() < DAY_MS) d.setTime(d.getTime() + DAY_MS);
  return d.toISOString();
}

export default function ConsoleMaintenance() {
  const { call, busy } = useCall();
  const [data, setData] = useState<Listing | null>(null);
  const [scope, setScope] = useState<'platform' | 'company'>('platform');
  const [tenant, setTenant] = useState('');
  const [now, setNow] = useState(false);
  const [startsAt, setStartsAt] = useState<string | null>(defaultStart);
  const [minutes, setMinutes] = useState<number | null>(DEFAULT_MINUTES);
  const [reason, setReason] = useState('');
  const [emergency, setEmergency] = useState('');
  const [incident, setIncident] = useState('');
  const [extra, setExtra] = useState<number | null>(DEFAULT_EXTRA_MINUTES);

  const load = useCallback(async () => {
    const d = await call<Listing>('platform_maintenance_list');
    if (d) { setData(d); setIncident(d.incident ?? ''); }
  }, [call]);
  useEffect(() => { void load(); }, [load]);

  const isEmergency = useMemo(
    () => now || !startsAt || new Date(startsAt).getTime() - Date.now() < DAY_MS,
    [now, startsAt],
  );
  const endText = useMemo(() => {
    const planned = startsAt ? new Date(startsAt).getTime() : NaN;
    const start = now ? Date.now() : planned;
    return Number.isFinite(start) && minutes ? when(new Date(start + minutes * MINUTE_MS).toISOString()) : '';
  }, [now, startsAt, minutes]);

  const ready = reason.trim().length >= MIN_REASON && !!minutes && (scope === 'platform' || !!tenant)
    && (!isEmergency || emergency.trim().length >= MIN_REASON) && (now || !!startsAt);

  const schedule = async () => {
    const id = await call<string>('platform_maintenance_schedule', {
      p_scope: scope, p_tenant_id: scope === 'company' ? tenant : null, p_starts_at: now ? null : startsAt,
      p_minutes: minutes, p_reason: reason.trim(), p_emergency_reason: isEmergency ? emergency.trim() : null,
    }, now ? 'Maintenance started. Everyone affected was emailed.' : 'Maintenance planned. Everyone affected was emailed.');
    if (id) { setReason(''); setEmergency(''); setNow(false); setStartsAt(defaultStart()); void load(); }
  };
  const act = async (fn: string, args: Record<string, unknown>, ok: string) => { if (await call(fn, args, ok)) void load(); };

  if (!data) return <Loader />;
  const running = data.windows.filter((w) => w.status === 'running');
  const planned = data.windows.filter((w) => w.status === 'planned');
  const past = data.windows.filter((w) => w.status === 'ended' || w.status === 'cancelled');
  const what = (w: Window) => (w.scope === 'platform' ? 'Whole platform' : w.company ?? 'A company');

  return (
    <div className="space-y-3 max-w-3xl">
      {running.map((w) => (
        <section key={w.id} className={`${card} space-y-2 ring-amber-500/50`}>
          <div className="flex items-center gap-2">
            <Wrench size={16} className="text-amber-600" />
            <h2 className="text-sm font-bold flex-1">Running: {what(w)}, {w.kind === 'restore' ? 'closed' : 'read-only'}</h2>
            <button type="button" className={btnQuiet} disabled={busy} onClick={() => void load()}><RefreshCw size={13} /> Refresh</button>
          </div>
          <p className="text-xs">{w.reason}. Started {when(w.started_at)}, expected to end {when(w.expected_end_at)}.</p>
          {new Date(w.expected_end_at).getTime() < Date.now() && (
            <Note tone="warn">Past its end time. Users see "taking longer than planned". End it, or add time.</Note>
          )}
          <p className="text-xs text-app-text-muted">You can still work everywhere. Everyone else can look but not save{w.kind === 'restore' ? ' (closed: not even look)' : ''}.</p>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Add minutes"><NumberInput value={extra} onChange={setExtra} min={5} max={720} decimals={0} /></Field>
            <button type="button" className={btnQuiet} disabled={busy || !extra}
              onClick={() => void act('platform_maintenance_extend', { p_id: w.id, p_minutes: extra }, 'More time added. Users see the new time.')}>Add time</button>
            <ConfirmButton label="End maintenance" tone="save" question="End this maintenance window?"
              details="Everything works again at once, and everyone affected is emailed that it is over."
              onConfirm={() => act('platform_maintenance_end', { p_id: w.id }, 'Maintenance ended. Everyone was emailed.')} />
          </div>
        </section>
      ))}

      <section className={`${card} space-y-3`}>
        <h2 className="text-sm font-bold">Plan maintenance</h2>
        <p className="text-xs text-app-text-muted">
          Owners and staff are emailed when you plan it and 1 hour before. The app and the shops show a notice from now until it ends.
          During it, people can look but not save; payments and scheduled jobs keep running.
        </p>
        <Field label="Who is affected">
          <Segmented ariaLabel="Who is affected" value={scope} onChange={setScope}
            options={[{ id: 'platform', label: 'Whole platform' }, { id: 'company', label: 'One company' }]} />
        </Field>
        {scope === 'company' && (
          <Field label="Company">
            <SearchableDropdown selectedValue={tenant} onChange={setTenant} placeholder="Choose a company"
              items={data.companies.map((c) => ({ id: c.id, label: c.name }))} />
          </Field>
        )}
        <Field label="When">
          <Segmented ariaLabel="When" value={now ? 'now' : 'later'} onChange={(v) => setNow(v === 'now')}
            options={[{ id: 'later', label: 'At a set time' }, { id: 'now', label: 'Now (emergency)' }]} />
        </Field>
        {!now && <Field label="Starts"><DateTimeInput value={startsAt} onChange={setStartsAt} /></Field>}
        <Field label="How long (minutes)" hint={endText ? `Ends about ${endText}` : undefined}>
          <NumberInput value={minutes} onChange={setMinutes} min={5} max={1440} decimals={0} />
        </Field>
        <Field label="Reason (users see this)">
          <TextInput value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Database upgrade" maxLength={140} />
        </Field>
        {isEmergency && (
          <Field label="Why it can't wait 24 hours" hint="Less than 24 hours' notice is an emergency. Kept in the record, not shown to users.">
            <TextInput value={emergency} onChange={(e) => setEmergency(e.target.value)} placeholder="Payments are failing" maxLength={200} />
          </Field>
        )}
        <div className="flex justify-end">
          <ConfirmButton label={now ? 'Start now' : 'Plan it'} tone={isEmergency ? 'warn' : 'save'} disabled={!ready || busy}
            question={now ? 'Start maintenance now?' : 'Plan this maintenance?'}
            details={`${scope === 'platform' ? 'Every company' : 'This company'} will be read-only${now ? ' from now' : ''}${endText ? ` until about ${endText}` : ''}. Owners and staff are emailed now.`}
            onConfirm={schedule} />
        </div>
      </section>

      {planned.length > 0 && (
        <section className={`${card} space-y-2`}>
          <h2 className="text-sm font-bold">Announced</h2>
          {planned.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center gap-2 text-xs border-t border-app-border pt-2 first:border-0 first:pt-0">
              <span className="flex-1 min-w-0">
                <b>{what(w)}</b>: {when(w.starts_at)} for {w.minutes} min. {w.reason}. {KIND_TEXT[w.kind]}{w.notified.reminder ? ', reminder sent' : ''}.
              </span>
              <ConfirmButton label="Start now" tone="warn" question="Start this window now?" details="It starts at once, before the announced time."
                onConfirm={() => act('platform_maintenance_start', { p_id: w.id }, 'Maintenance started.')} />
              <ConfirmButton label="Cancel" tone="danger" question="Cancel this maintenance?" details="Everyone who was told is emailed that it won't happen."
                onConfirm={() => act('platform_maintenance_cancel', { p_id: w.id }, 'Cancelled. Everyone was emailed.')} />
            </div>
          ))}
        </section>
      )}

      <section className={`${card} space-y-2`}>
        <h2 className="text-sm font-bold">Problem message</h2>
        <p className="text-xs text-app-text-muted">
          For an unplanned problem: one line every user sees at the top of the app. It changes nothing else. Clear it when fixed.
        </p>
        <Field label="Message">
          <TextInput value={incident} onChange={(e) => setIncident(e.target.value)} placeholder="M-Pesa payments are slow. We are on it." maxLength={200} />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          {data.incident && (
            <button type="button" className={btnQuiet} disabled={busy}
              onClick={() => void act('platform_status_incident_set', { p_message: '' }, 'Message cleared.')}>Clear</button>
          )}
          <button type="button" className={btnQuiet} disabled={busy || !incident.trim() || incident.trim() === data.incident}
            onClick={() => void act('platform_status_incident_set', { p_message: incident }, 'Message shown to everyone.')}>Show it</button>
        </div>
        <p className="text-[11px] text-app-text-muted">
          Copy for when the database is down: {data.pushed_at ? `last sent ${when(data.pushed_at)}` : 'not sent yet (set up the status store, see docs/TO_FINISH.md)'}.
        </p>
      </section>

      {past.length > 0 && (
        <section className={`${card} space-y-1 text-xs`}>
          <h2 className="text-sm font-bold">History</h2>
          {past.map((w) => (
            <div key={w.id}>
              {when(w.started_at ?? w.starts_at)}: <b>{what(w)}</b>, {KIND_TEXT[w.kind]}, {STATUS_TEXT[w.status]}
              {w.ended_at ? ` at ${when(w.ended_at)}` : ''}. {w.reason}.
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
