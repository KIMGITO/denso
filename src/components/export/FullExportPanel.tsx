// src/components/export/FullExportPanel.tsx
// Settings > Export data > Everything (20261231027): one ZIP of every record the company has, from the
// first day, plus its uploaded files. Built on the server (export-company); the person who asked is
// emailed a link valid 7 days, and the last exports are listed here to download again.
// Needs export.data; the database checks it again.
import { useCallback, useEffect, useState } from 'react';
import { Archive, Download, RefreshCw } from 'lucide-react';
import { saveFromLink } from '../../core/native/FileService';
import { getSupabase } from '../../services/supabaseClient';
import { useAppStore } from '../../stores/appStore';
import { toUserMessage } from '../../utils/userError';
import { everyWhileVisible } from '../../utils/visiblePoll';

interface ExportRow {
  id: string; status: 'queued' | 'building' | 'ready' | 'failed' | 'expired'; reason: string; path: string | null;
  size_bytes: number | null; rows_count: number | null; files_count: number | null; created_at: string;
  ready_at: string | null; expires_at: string | null; error: string | null;
}

const LINK_SECONDS = 600;
const POLL_MS = 15_000;
const MB = 1_048_576;
const STATUS: Record<ExportRow['status'], string> = {
  queued: 'Waiting to start', building: 'Being built', ready: 'Ready', failed: "Couldn't be built", expired: 'Link expired',
};

/** Exports listed here (the newest). */
const SHOWN = 5;

function sizeText(b: number | null): string {
  if (!b) return '';
  if (b < MB) return 'under 1 MB';
  return `${(b / MB).toLocaleString('en-KE', { maximumFractionDigits: 1 })} MB`;
}
const dayText = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export default function FullExportPanel({ businessId }: { businessId: string }) {
  const { showToast } = useAppStore();
  const [rows, setRows] = useState<ExportRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [fetching, setFetching] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await getSupabase().from('data_exports')
      .select('id, status, reason, path, size_bytes, rows_count, files_count, created_at, ready_at, expires_at, error')
      .order('created_at', { ascending: false }).limit(SHOWN);
    setRows((data ?? []) as ExportRow[]);
  }, []);
  useEffect(() => { void load(); }, [load, businessId]);
  const waiting = rows.some((r) => r.status === 'queued' || r.status === 'building');
  useEffect(() => (waiting ? everyWhileVisible(() => void load(), POLL_MS) : undefined), [waiting, load]);

  const ask = async () => {
    setBusy(true);
    const { error } = await getSupabase().rpc('request_company_export', { p_business_id: businessId });
    setBusy(false);
    if (error) { showToast("Couldn't start", toUserMessage(error, 'Please try again.'), undefined, 'error'); return; }
    showToast('Export started', "We'll email you the link when ready.", undefined, 'success');
    void load();
  };

  const download = async (r: ExportRow) => {
    if (!r.path) return;
    const { data, error } = await getSupabase().storage.from('data-exports').createSignedUrl(r.path, LINK_SECONDS, { download: true });
    if (error || !data) { showToast("Couldn't open", toUserMessage(error, 'Please try again.'), undefined, 'error'); return; }
    setFetching(r.id);
    try {
      const saved = await saveFromLink(data.signedUrl, r.path.split('/').pop() || 'export.zip', r.size_bytes);
      if (!saved) showToast('Download started', "It's big, so your browser is saving it. Look in its downloads.", undefined, 'success');
    } catch (err) {
      showToast("Couldn't download", toUserMessage(err, 'Please try again.'), undefined, 'error');
    }
    setFetching(null);
  };

  return (
    <div className="bg-app-card border border-app-border rounded-3xl p-5 flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="size-10 shrink-0 rounded-2xl bg-app-bg ring-1 ring-app-border flex items-center justify-center">
          <Archive className="size-5 text-amber-600" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-app-text">Everything</h3>
          <p className="text-xs text-app-text-muted">
            Every record, picture and file as ZIP, emailed.
          </p>
        </div>
        <button type="button" onClick={() => void load()} aria-label="Refresh" className="shrink-0 p-1.5 rounded-lg text-app-text-muted hover:bg-app-bg">
          <RefreshCw className="size-4" />
        </button>
      </div>

      {rows.length > 0 && (
        <ul className="flex flex-col divide-y divide-app-border text-xs">
          {rows.map((r) => (
            <li key={r.id} className="py-2 flex items-center gap-2">
              <span className="flex-1 min-w-0">
                <span className="font-semibold">{STATUS[r.status]}</span>
                <span className="text-app-text-muted">
                  {' '}{dayText(r.created_at)}{r.reason === 'before_delete' ? ', made before deleting the company' : ''}
                  {r.status === 'ready' ? `, ${sizeText(r.size_bytes)}, until ${dayText(r.expires_at)}` : ''}
                </span>
              </span>
              {r.status === 'ready' && (
                <button type="button" disabled={fetching !== null} onClick={() => void download(r)} className="disabled:opacity-50 shrink-0 inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                  <Download className="size-3.5" /> {fetching === r.id ? 'Getting it…' : 'Download'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <button type="button" disabled={busy || waiting} onClick={() => void ask()}
        className="self-end inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 px-4 py-2.5 text-sm font-bold disabled:opacity-50">
        <Archive className="size-4" /> {waiting ? 'Being built…' : 'Export everything'}
      </button>
    </div>
  );
}
