// Email logs: every email sent or tried, newest first, with what happened to it. "Accepted" means
// the email service took it; "Delivered" and "Opened" appear only when the service reports them
// (many mail apps hide opens). Never shows the email's contents, codes or payment details.
import { useEffect, useState } from 'react';
import { ChevronDown, Paperclip, RotateCw, Search } from 'lucide-react';
import { SearchInput } from '../../components/shared/Input';
import { FilterChips } from '../../components/shared/Choice';
import SearchableDropdown from '../../components/SearchableDropdown';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { ErrorBox, ScreenHeading, secondaryClass } from '../marketing/shared';
import { LOG_PAGE, loadEmailLogs, retryEmail, type EmailKindInfo, type EmailLogRow, type EmailStatus } from '../../services/emailAdmin';
import { EVENT_LABELS, STATUS_INFO, when } from './labels';
import { ToolButton } from './ToolButton';
import { Loader } from '@/src/components/shared/Loader';

type StatusFilter = 'all' | EmailStatus | 'processing';

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'queued', label: 'Waiting' },
  { id: 'processing', label: 'Sending' },
  { id: 'sent', label: 'Accepted' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'opened', label: 'Opened' },
  { id: 'bounced', label: 'Bounced' },
  { id: 'failed', label: 'Failed' },
  { id: 'skipped', label: 'Not sent' },
];
const SEARCH_DELAY_MS = 350;
const KB = 1024;

function StatusBadge({ status }: { status: EmailStatus }) {
  const s = STATUS_INFO[status];
  return <span title={s.help} className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.tone}`}>{s.label}</span>;
}

function LogRow({ row, canEdit, onRetried }: { row: EmailLogRow; canEdit: boolean; onRetried: () => void }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const [open, setOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await retryEmail(row.id);
      showToast('Email', 'Sending it again.', undefined, 'success');
      onRetried();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not send it again.'), undefined, 'error');
    } finally {
      setRetrying(false);
    }
  };
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-app-bg">
        <StatusBadge status={row.status} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-app-text">{row.subject || row.kindLabel}</div>
          <div className="truncate text-xs text-app-text-muted">
            {row.toName ? `${row.toName} <${row.to ?? ''}>` : row.to ?? 'No address'}, {row.kindLabel}
          </div>
        </div>
        <span className="shrink-0 text-xs text-app-text-muted">{when(row.createdAt)}</span>
        <ChevronDown size={16} className={`shrink-0 text-app-text-muted transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-app-border bg-app-bg/50 px-4 py-3 text-sm">
          <p className="text-xs text-app-text-muted">{STATUS_INFO[row.status].help}</p>
          {row.error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">{row.error}</p>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
            {row.reference && (<><dt className="text-app-text-muted">Document</dt><dd className="text-app-text">{row.reference}</dd></>)}
            {row.attachment && (<><dt className="text-app-text-muted">Attached</dt><dd className="inline-flex items-center gap-1 text-app-text"><Paperclip size={12} />{row.attachment.filename} ({Math.max(1, Math.round(row.attachment.bytes / KB))} KB)</dd></>)}
            {row.sendAfter !== row.createdAt && (<><dt className="text-app-text-muted">Due</dt><dd className="text-app-text">{when(row.sendAfter)}</dd></>)}
            <dt className="text-app-text-muted">Tries</dt><dd className="text-app-text">{row.attempts}</dd>
            {row.providerId && (<><dt className="text-app-text-muted">Service reference</dt><dd className="break-all font-mono text-app-text">{row.providerId}</dd></>)}
            {row.businessName && (<><dt className="text-app-text-muted">Business</dt><dd className="text-app-text">{row.businessName}</dd></>)}
          </dl>
          {row.events && row.events.length > 0 && (
            <ol className="space-y-1 border-l-2 border-app-border pl-3">
              {row.events.map((e, i) => (
                <li key={`${e.at}:${i}`} className="text-xs">
                  <span className="font-medium text-app-text">{EVENT_LABELS[e.event] ?? e.event}</span>
                  <span className="text-app-text-muted">, {when(e.at)}{e.detail ? `: ${e.detail}` : ''}</span>
                </li>
              ))}
            </ol>
          )}
          {canEdit && row.canRetry && (
            <div className="flex justify-end"><button type="button" className={secondaryClass} disabled={retrying} onClick={retry}>
              <RotateCw size={14} /> {retrying ? 'Sending...' : 'Send again'}
            </button></div>
          )}
        </div>
      )}
    </li>
  );
}

export default function LogsScreen({ businessId, kinds, canEdit }: { businessId: string | null; kinds: EmailKindInfo[]; canEdit: boolean }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [kind, setKind] = useState('');
  const [rows, setRows] = useState<EmailLogRow[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const [finding, setFinding] = useState(false);
  // Closing the search also clears it, so no filter stays on out of sight.
  const toggleFinding = () => {
    if (finding) { setSearch(''); setQuery(''); setKind(''); }
    setFinding(!finding);
  };

  useEffect(() => {
    const t = setTimeout(() => setQuery(search), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [search]);

  const fetchPage = async (before?: string): Promise<EmailLogRow[]> =>
    loadEmailLogs(businessId, { search: query, status: status === 'all' ? undefined : status, kind: kind || undefined, before });

  useEffect(() => {
    let live = true;
    (async () => {
      setLoading(true);
      try {
        const page = await fetchPage();
        if (!live) return;
        setRows(page);
        setMore(page.length === LOG_PAGE);
        setError(null);
      } catch (e) {
        if (live) setError(toUserMessage(e, 'Could not load the logs.'));
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, query, status, kind, n]);

  const loadMore = async () => {
    const last = rows[rows.length - 1];
    if (!last) return;
    try {
      const page = await fetchPage(last.createdAt);
      setRows((r) => [...r, ...page]);
      setMore(page.length === LOG_PAGE);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load more.'));
    }
  };

  return (
    <div className="space-y-4">
      <ScreenHeading title="Logs">Every email, newest first. Tap for details.</ScreenHeading>
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <FilterChips ariaLabel="Status" value={status} onChange={setStatus} options={STATUS_FILTERS} className="min-w-0 flex-1" />
          <ToolButton label={finding ? 'Close search' : 'Search'} on={finding} onClick={toggleFinding}><Search size={16} /></ToolButton>
          <ToolButton label="Refresh" disabled={loading} onClick={() => setN((x) => x + 1)}><RotateCw size={16} className={loading ? 'animate-spin' : ''} /></ToolButton>
        </div>
        {finding && (
          <div className="grid gap-2 sm:grid-cols-[1fr_16rem]">
            <SearchInput autoFocus value={search} onChange={setSearch} placeholder="Search by address, name, subject or document number" />
            <SearchableDropdown
              items={[{ id: '', label: 'All emails' }, ...kinds.map((k) => ({ id: k.kind, label: k.label }))]}
              selectedValue={kind}
              onChange={setKind}
              placeholder="All emails"
              searchPlaceholder="Find an email"
            />
          </div>
        )}
      </div>
      {error && <ErrorBox message={error} onRetry={() => setN((x) => x + 1)} />}
      {loading && rows.length === 0 && <Loader />}
      {!loading && !error && rows.length === 0 && (
        <p className="rounded-xl border border-dashed border-app-border p-6 text-center text-sm text-app-text-muted">
          {query || kind || status !== 'all' ? 'No emails match.' : 'No emails yet. They appear once queued.'}
        </p>
      )}
      {rows.length > 0 && (
        <ul className="divide-y divide-app-border overflow-hidden rounded-xl border border-app-border bg-app-card">
          {rows.map((r) => <LogRow key={r.id} row={r} canEdit={canEdit} onRetried={() => setN((x) => x + 1)} />)}
        </ul>
      )}
      {more && <button type="button" className={secondaryClass} onClick={loadMore}>Show older</button>}
    </div>
  );
}
