// Console: problem reports from every company (About this app → Report a problem).
// Each report is saved before the Telegram alert is tried, so one whose alert failed is still
// here, marked "Alert not sent", with Send again. Status: open → being looked at → fixed; the
// note is shown to the company under Your reports.

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  loadProblemReports, retryProblemReport, setProblemReportStatus,
  REPORT_STATUS_LABEL, SEVERITY_LABEL,
  type ReportStatus, type SavedProblemReport,
} from '../../services/problemReportService';
import { SCREEN_BY_ID } from '../../utils/screens';
import { TextInput } from '../../components/shared/Input';
import { Segmented } from '../../components/shared/Choice';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { Note, card, when, btnQuiet } from './common';

type Filter = 'not_resolved' | 'unsent' | 'all';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'not_resolved', label: 'Not fixed' },
  { id: 'unsent', label: 'Alert not sent' },
  { id: 'all', label: 'All' },
];

const SEVERITY_TONE: Record<string, string> = {
  blocking: 'text-red-600',
  broken: 'text-amber-600',
  minor: 'text-app-text-muted',
};

const toast = (title: string, msg: string, kind: 'success' | 'error') =>
  useNotificationStore.getState().showToast(title, msg, undefined, kind);

export function ProblemReports() {
  const [filter, setFilter] = useState<Filter>('not_resolved');
  const [rows, setRows] = useState<SavedProblemReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      setRows(await loadProblemReports(null, filter === 'all' ? null : filter));
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, "Couldn't load problem reports."));
    }
  }, [filter]);
  useEffect(() => { void load(); }, [load]);

  const retry = async (r: SavedProblemReport) => {
    setBusy(r.id);
    try {
      const ok = await retryProblemReport(r.id);
      toast(ok ? 'Alert sent' : 'Still not sent', ok ? `${r.reference} went to Telegram.` : 'Telegram did not take it. See the reason on the report.', ok ? 'success' : 'error');
    } catch (e) {
      toast('Not sent', e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(null);
      void load();
    }
  };

  const setStatus = async (r: SavedProblemReport, status: ReportStatus) => {
    setBusy(r.id);
    try {
      await setProblemReportStatus(r.id, status, notes[r.id]);
      setNotes((n) => ({ ...n, [r.id]: '' }));
      void load();
    } catch (e) {
      toast('Not saved', toUserMessage(e, "Couldn't change the status."), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<Filter>
          options={FILTERS}
          value={filter}
          onChange={setFilter}
          size="sm"
          ariaLabel="Which reports"
        />
        <button
          type="button"
          className={btnQuiet}
          onClick={() => void load()}
          aria-label="Refresh"
        >
          <RefreshCw size={14} />
        </button>
      </div>
      {error && <Note tone="danger">{error}</Note>}
      {!rows && !error && (
        <p className="text-sm text-app-text-muted">Loading...</p>
      )}
      {rows && rows.length === 0 && (
        <p className={`${card} text-sm text-app-text-muted`}>
          No reports here.
        </p>
      )}
      {rows?.map((r) => (
        <div key={r.id} className={`${card} space-y-2`}>
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold break-words">{r.summary}</p>
              <p className="text-xs text-app-text-muted">
                <span className="font-mono">{r.reference}</span>{' '}
                {r.businessName ?? 'Company'} {r.reporter} {when(r.createdAt)}
              </p>
              <p className="text-xs text-app-text-muted">
                <span className={SEVERITY_TONE[r.severity] ?? ''}>
                  {SEVERITY_LABEL[r.severity] ?? r.severity}
                </span>
                {'   '}
                {r.screen
                  ? SCREEN_BY_ID.get(r.screen as never)?.title ?? r.screen
                  : 'Screen not given'}
                {'   '}
                {r.appVersion ?? '?'} on {r.platform ?? '?'}
              </p>
            </div>
            <span className="rounded-full bg-app-bg px-2 py-0.5 text-[11px] font-medium">
              {REPORT_STATUS_LABEL[r.status] ?? r.status}
            </span>
          </div>
          {r.details && (
            <p className="rounded-xl bg-app-bg p-2.5 text-xs whitespace-pre-wrap break-words">
              {r.details}
            </p>
          )}
          {r.notifyStatus !== 'sent' && (
            <Note tone="warn">
              Alert not sent ({r.notifyAttempts}{' '}
              {r.notifyAttempts === 1 ? 'try' : 'tries'})
              {r.notifyError ? `: ${r.notifyError}` : ''}.{' '}
              <button
                type="button"
                onClick={() => void retry(r)}
                disabled={busy === r.id}
                className="font-semibold underline cursor-pointer disabled:opacity-50"
              >
                Send again
              </button>
            </Note>
          )}
          {r.statusNote && (
            <p className="text-xs">
              <span className="text-app-text-muted">Note to them:</span>{' '}
              {r.statusNote}
              {r.statusBy ? ` (${r.statusBy})` : ''}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <TextInput
              value={notes[r.id] ?? ''}
              onChange={(e) =>
                setNotes((n) => ({ ...n, [r.id]: e.target.value }))
              }
              placeholder="Note to the company (optional)"
              maxLength={500}
              className="flex-1 min-w-[12rem]"
              size="sm"
            />
            <Segmented<ReportStatus>
              options={(Object.keys(REPORT_STATUS_LABEL) as ReportStatus[]).map(
                (s) => ({ id: s, label: REPORT_STATUS_LABEL[s] }),
              )}
              value={r.status}
              onChange={(s) => void setStatus(r, s)}
              size="sm"
              ariaLabel="Status"
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export default ProblemReports;
