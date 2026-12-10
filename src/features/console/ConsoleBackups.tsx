// src/features/console/ConsoleBackups.tsx
// Platform Console > Backups: is the database backed up, what ran, and "Request restore".
// The backups are made by the runner (backup-runner/), not by the app. This screen only reads the
// records the runner reports, and records a restore request that the restore tool then checks.
// Plan and steps: docs/BACKUP_AND_RESTORE_RUNBOOK.md.

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import SearchableDropdown from '../../components/SearchableDropdown';
import { Field, TextInput } from '../../components/shared/Input';
import { ConfirmButton, Note, btnQuiet, card, useCall, when } from './common';
import { Loader } from '@/src/components/shared/Loader';

interface LastRun { at: string; status: string; message: string | null }
interface Overview {
  last_ok_at: string | null;
  last_ok_name: string | null;
  last_size_bytes: number | null;
  healthy: boolean;
  next_run_at: string;
  kept_hourly: number;
  kept_daily: number;
  size_30d_bytes: number;
  last_cleanup: LastRun | null;
  last_files: LastRun | null;
  last_restore_test: LastRun | null;
  failures_7d: number;
  runner_connected: boolean;
  maintenance: boolean;
  restores: Array<{ id: string; backup_name: string; taken_at: string; status: string; sales_lost: number; businesses_affected: number; requested_at: string; message: string | null }>;
}
interface Run {
  id: number; kind: string; status: string; name: string | null; taken_at: string | null; size_bytes: number | null;
  verified: boolean; is_daily: boolean; step: string | null; message: string | null; run_url: string | null; created_at: string;
}
interface Preview { taken_at: string; size_bytes: number; hours_lost: number; sales_lost: number; businesses_affected: number }

const KIND: Record<string, string> = { backup: 'Database backup', cleanup: 'Cleanup', files: 'Files copy', restore_test: 'Restore test' };
const size = (b: number | null | undefined) => {
  const n = Number(b) || 0;
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
};
const utcMinute = (iso: string) => new Date(iso).toISOString().slice(0, 16).replace('T', ' ');

function Last({ label, run }: { label: string; run: LastRun | null }) {
  return (
    <div className="text-xs">
      <span className="text-app-text-muted">{label}: </span>
      {run ? (
        <span className={run.status === 'ok' ? '' : 'font-semibold text-red-600'}>{when(run.at)}, {run.status === 'ok' ? 'worked' : 'failed'}{run.message ? ` (${run.message})` : ''}</span>
      ) : 'not run yet'}
    </div>
  );
}

export default function ConsoleBackups() {
  const { call, busy } = useCall();
  const [ov, setOv] = useState<Overview | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [pick, setPick] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [typed, setTyped] = useState('');

  const load = useCallback(async () => {
    setOv(await call<Overview>('platform_backups_overview'));
    setRuns((await call<Run[]>('platform_backups_list', { p_limit: 60 })) ?? []);
  }, [call]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    setPreview(null);
    setTyped('');
    if (!pick) return;
    call<Preview>('platform_backup_restore_request', { p_name: pick, p_preview: true }).then(setPreview);
  }, [pick, call]);

  const goodBackups = runs.filter((r) => r.kind === 'backup' && r.status === 'ok' && r.verified && r.name);
  const timeText = preview ? utcMinute(preview.taken_at) : '';

  const request = async () => {
    const done = await call('platform_backup_restore_request', { p_name: pick, p_confirm: typed.trim() },
      'Restore requested. Run the restore tool on your computer (see the runbook, section 7).');
    if (done) { setPick(''); load(); }
  };
  const cancel = async (id: string) => { if (await call('platform_backup_restore_cancel', { p_id: id }, 'Request cancelled.')) load(); };

  if (!ov) return <Loader />;

  return (
    <div className="space-y-3 max-w-3xl">
      {!ov.runner_connected && (
        <Note tone="warn">
          The backup runner is not connected yet. Finish the setup in the runbook (section 10): until then no automatic backup is running.
        </Note>
      )}
      {ov.maintenance && <Note tone="warn">A restore window is open: every company is closed (Console > Maintenance). It ends when the restore finishes, or with the restore tool.</Note>}

      <section className={`${card} space-y-2`}>
        <div className="flex items-center gap-2">
          {ov.healthy ? <CheckCircle2 size={18} className="text-emerald-600" /> : <ShieldAlert size={18} className="text-red-600" />}
          <h2 className="text-sm font-bold">{ov.healthy ? 'Backed up' : 'No verified backup in the last 2 hours'}</h2>
          <button type="button" className={`${btnQuiet} ml-auto`} disabled={busy} onClick={load}><RefreshCw size={13} /> Refresh</button>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div><div className="text-app-text-muted">Last good backup</div><div className="font-semibold">{ov.last_ok_at ? when(ov.last_ok_at) : 'none'}</div></div>
          <div><div className="text-app-text-muted">Next run</div><div className="font-semibold">{when(ov.next_run_at)}</div></div>
          <div><div className="text-app-text-muted">Last size</div><div className="font-semibold">{ov.last_size_bytes ? size(ov.last_size_bytes) : '-'}</div></div>
          <div><div className="text-app-text-muted">Kept</div><div className="font-semibold">{ov.kept_hourly} hourly, {ov.kept_daily} daily</div></div>
        </div>
        <div className="space-y-0.5 border-t border-app-border pt-2">
          <Last label="Cleanup" run={ov.last_cleanup} />
          <Last label="Files copy" run={ov.last_files} />
          <Last label="Restore test" run={ov.last_restore_test} />
          <div className="text-xs"><span className="text-app-text-muted">Failures in 7 days: </span><span className={ov.failures_7d ? 'font-semibold text-red-600' : ''}>{ov.failures_7d}</span></div>
        </div>
      </section>

      <section className={`${card} space-y-3`}>
        <h2 className="text-sm font-bold">Request restore</h2>
        <p className="text-xs text-app-text-muted">
          Rolls every business back to a backup. Try the "look at an old copy" restore first (runbook, section 6): it does not touch live.
          This only records the request; nothing changes until you run the restore tool on your computer.
        </p>
        <Field label="Backup">
          <SearchableDropdown
            selectedValue={pick}
            onChange={setPick}
            placeholder="Choose a backup"
            items={goodBackups.map((r) => ({ id: r.name as string, label: `${utcMinute(r.taken_at ?? r.created_at)} UTC`, sublabel: size(r.size_bytes) }))}
          />
        </Field>
        {preview && (
          <div className="rounded-xl bg-red-500/10 p-3 text-xs space-y-1">
            <div>Backup time: <b>{timeText} UTC</b>, {size(preview.size_bytes)}, checked.</div>
            <div>About <b>{preview.hours_lost} hours</b> of work would be lost: <b>{preview.sales_lost}</b> sales in <b>{preview.businesses_affected}</b> businesses.</div>
            <Field label={`Type ${timeText} to confirm`}>
              <TextInput value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={timeText} />
            </Field>
            <div className="flex justify-end">
              <ConfirmButton
                label="Request restore"
                tone="danger"
                disabled={typed.trim() !== timeText}
                question="Request this restore?"
                details="This records the request and sends a message to Telegram. Live data is not changed until the restore tool is run."
                onConfirm={request}
              />
            </div>
          </div>
        )}
        {ov.restores.length > 0 && (
          <div className="space-y-1 border-t border-app-border pt-2 text-xs">
            <div className="font-semibold">Restore history</div>
            {ov.restores.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2">
                <span>{when(r.requested_at)}: backup of {utcMinute(r.taken_at)} UTC, {r.status}{r.message ? ` (${r.message})` : ''}</span>
                {r.status === 'requested' && <button type="button" className={btnQuiet} onClick={() => cancel(r.id)}>Cancel</button>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={`${card} space-y-1`}>
        <h2 className="text-sm font-bold">Recent runs</h2>
        {runs.length === 0 && <p className="text-xs text-app-text-muted">Nothing reported yet.</p>}
        {runs.map((r) => (
          <div key={r.id} className="flex flex-wrap items-baseline gap-x-2 border-b border-app-border/50 py-1 text-xs last:border-0">
            <span className="w-32 shrink-0 text-app-text-muted">{when(r.created_at)}</span>
            <span className="font-semibold">{KIND[r.kind] ?? r.kind}</span>
            <span className={r.status === 'ok' ? 'text-emerald-600' : 'font-semibold text-red-600'}>{r.status === 'ok' ? 'worked' : r.status === 'check_failed' ? 'check failed' : 'failed'}</span>
            {r.size_bytes ? <span className="text-app-text-muted">{size(r.size_bytes)}</span> : null}
            {r.is_daily && <span className="text-app-text-muted">daily</span>}
            {r.step && r.status !== 'ok' && <span className="text-app-text-muted">at {r.step}</span>}
            {r.message && <span className="text-app-text-muted">{r.message}</span>}
            {r.run_url && <a href={r.run_url} target="_blank" rel="noreferrer" className="ml-auto text-sky-600 underline">run</a>}
          </div>
        ))}
      </section>
    </div>
  );
}
