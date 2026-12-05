// src/components/ReportProblemForm.tsx
// About this app → Report a problem. Needs support.report (owners and admins have it; the owner
// can give it to other roles). The ops-alert function saves the report first, then alerts the
// developer's Telegram. "Sent" is only shown once the server has returned the saved report's
// reference; if the alert failed, the report is still saved and "Your reports" below can send it
// again.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Send, CheckCircle2, AlertTriangle, RefreshCw, Clock } from 'lucide-react';
import {
  sendProblemReport, loadProblemReports, retryProblemReport,
  SEVERITY_LABEL, REPORT_STATUS_LABEL,
  type ProblemSeverity, type SentReport, type SavedProblemReport,
} from '../services/problemReportService';
import { useUiStore } from '../stores/uiStore';
import { SCREENS, SCREEN_BY_ID } from '../utils/screens';
import { Segmented } from './shared/Choice';
import { TextArea } from './shared/Input';
import { SEVERITY_TONE, severityPill, statusPill } from './problemReportTones';
import SearchableDropdown from './SearchableDropdown';
import { toUserMessage } from '../utils/userError';

const NOT_SURE = 'not-sure';
/** How many of the business's reports the list shows. */
const REPORTS_SHOWN = 20;

/** Longest "What went wrong?" answer (the server keeps 200). */
const SUMMARY_MAX = 200;
/** Longest "What were you doing" answer. */
const DETAILS_MAX = 4000;

/** The screen the user came from before opening About (where the problem most likely was). */
function lastScreen(): string {
  const history = useUiStore.getState().tabHistory ?? [];
  return [...history].reverse().find((tab) => tab !== 'about') ?? NOT_SURE;
}

export function ReportProblemForm({ businessId }: { businessId: string }) {
  const [severity, setSeverity] = useState<ProblemSeverity>('broken');
  const [summary, setSummary] = useState('');
  const [details, setDetails] = useState('');
  const [screen, setScreen] = useState<string>(lastScreen);
  const [state, setState] = useState<{ kind: 'idle' | 'sending' } | { kind: 'sent'; sent: SentReport } | { kind: 'failed'; message: string }>({ kind: 'idle' });
  const [listKey, setListKey] = useState(0);

  const screens = useMemo(
    () => [{ id: NOT_SURE, label: 'Not sure / whole app' }, ...SCREENS.map((s) => ({ id: s.id, label: s.title, sublabel: s.group }))],
    [],
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim() || state.kind === 'sending') return;
    setState({ kind: 'sending' });
    try {
      const sent = await sendProblemReport({ businessId, severity, summary, details, screen: screen === NOT_SURE ? null : screen });
      setState({ kind: 'sent', sent });
      setSummary('');
      setDetails('');
      setSeverity('broken');
      setListKey((k) => k + 1);
    } catch (err) {
      setState({ kind: 'failed', message: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div>
      {state.kind === 'sent' ? (
        <div className="px-3 py-4 text-sm flex flex-col gap-2" role="status">
          <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-600">
            <CheckCircle2 size={15} aria-hidden="true" /> Report saved
          </p>
          <p className="text-app-text-muted">
            Reference <span className="font-mono text-app-text">{state.sent.reference}</span>.{' '}
            {state.sent.notified
              ? 'The developer has been told. Problems that stop work are looked at the same day.'
              : "It is saved, but the alert to the developer didn't go through yet. Use Send again under Your reports."}
          </p>
          <button type="button" onClick={() => setState({ kind: 'idle' })} className="self-start text-sm font-semibold text-emerald-600 cursor-pointer">
            Report another problem
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="px-3 py-3 flex flex-col gap-3 text-sm">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-app-text-muted">How bad is it?</span>
            <Segmented<ProblemSeverity>
              options={(Object.keys(SEVERITY_LABEL) as ProblemSeverity[]).map((key) => ({ id: key, label: SEVERITY_LABEL[key], selectedClass: SEVERITY_TONE[key].selected }))}
              value={severity}
              onChange={setSeverity}
              size="sm"
              ariaLabel="How bad is it?"
            />
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-app-text-muted">What went wrong?</span>
            <TextArea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              maxLength={SUMMARY_MAX}
              showCount
              required
              placeholder="e.g. M-Pesa payments are not showing"
            />
          </label>

          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-app-text-muted">Where did it happen?</span>
            <SearchableDropdown items={screens} selectedValue={screen} onChange={setScreen} placeholder="Choose a screen" searchPlaceholder="Search screens" />
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-app-text-muted">What were you doing when it happened? (optional)</span>
            <TextArea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={DETAILS_MAX}
              placeholder="Steps, and any message you saw"
            />
          </label>

          {state.kind === 'failed' && (
            <p className="inline-flex items-start gap-1.5 text-red-500" role="alert">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> {state.message} Nothing was saved.
            </p>
          )}

          <button
            type="submit"
            disabled={!summary.trim() || state.kind === 'sending'}
            className="self-start px-4 py-2.5 min-h-11 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Send size={15} aria-hidden="true" />
            {state.kind === 'sending' ? 'Sending…' : 'Send to developer'}
          </button>
        </form>
      )}
      <YourReports businessId={businessId} refreshKey={listKey} />
    </div>
  );
}

/** The business's own reports: reference, who, when, where, status, and whether the alert went. */
function YourReports({ businessId, refreshKey }: { businessId: string; refreshKey: number }) {
  const [reports, setReports] = useState<SavedProblemReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setReports(await loadProblemReports(businessId));
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, "Couldn't load your reports."));
    }
  }, [businessId]);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const retry = async (r: SavedProblemReport) => {
    setBusy(r.id);
    try {
      await retryProblemReport(r.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
      void load();
    }
  };

  if (error && !reports) return <p className="px-3 pb-3 text-xs text-red-500">{error}</p>;
  if (!reports || reports.length === 0) return null;

  return (
    <div className="border-t border-app-border/70 px-3 py-3">
      <h3 className="text-xs font-semibold text-app-text-muted">
        Your reports
      </h3>
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
      <ul className="mt-2 space-y-2">
        {reports.slice(0, REPORTS_SHOWN).map((r) => (
          <li key={r.id} className={`rounded-xl border-l-4 bg-app-bg p-2.5 text-xs ${SEVERITY_TONE[r.severity]?.edge ?? SEVERITY_TONE.minor.edge}`}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-app-text break-words whitespace-pre-line">
                  {r.summary}
                </p>
                <p className="text-app-text-muted">
                  <span className="font-mono">{r.reference}</span> {r.reporter}{' '}
                  {new Date(r.createdAt).toLocaleString('en-KE', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                  {r.screen && (
                    <>
                      {' '}
                      {SCREEN_BY_ID.get(r.screen as never)?.title ?? r.screen}
                    </>
                  )}
                </p>
              </div>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className={statusPill(r.status)}>{REPORT_STATUS_LABEL[r.status] ?? r.status}</span>
                <span className={severityPill(r.severity)}>{SEVERITY_LABEL[r.severity] ?? r.severity}</span>
              </span>
            </div>
            {r.statusNote && (
              <p className="mt-1 text-app-text">Developer: {r.statusNote}</p>
            )}
            {r.notifyStatus !== 'sent' && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <Clock size={12} aria-hidden="true" /> Saved, but the
                  developer hasn't been alerted yet
                </span>
                <button
                  type="button"
                  onClick={() => void retry(r)}
                  disabled={busy === r.id}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-app-text ring-1 ring-app-border hover:bg-app-card cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    size={12}
                    className={busy === r.id ? 'animate-spin' : ''}
                    aria-hidden="true"
                  />{' '}
                  Send again
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default ReportProblemForm;
