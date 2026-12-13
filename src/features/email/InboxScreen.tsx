// Inbox: emails people sent to this business's addresses (support, info, orders...) and their
// answers to its emails. Each person sees only the mailboxes their role is given (Mailboxes
// screen); the database checks it again. Wide screens show the list and the open conversation
// side by side; phones show one at a time.
import { useEffect, useMemo, useState } from 'react';
import { Mail } from 'lucide-react';
import SearchableDropdown from '../../components/SearchableDropdown';
import { SearchInput } from '../../components/shared/Input';
import { FilterChips, type ChoiceOption } from '../../components/shared/Choice';
import CountBadge from '../../components/shared/CountBadge';
import { toUserMessage } from '../../utils/userError';
import { ErrorBox, ScreenHeading, secondaryClass, useLoad } from '../marketing/shared';
import { loadInboxOverview, loadThreads, THREAD_PAGE, type ThreadFilter, type ThreadRow } from '../../services/emailInbox';
import { when } from './labels';
import ThreadView from './ThreadView';
import { Loader } from '@/src/components/shared/Loader';

const SEARCH_DELAY_MS = 300;

function ThreadItem({ t, on, onOpen, label }: { t: ThreadRow; on: boolean; onOpen: () => void; label: string }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={on ? 'true' : undefined}
        className={`flex w-full min-w-0 gap-3 px-4 py-3 text-left transition cursor-pointer ${on ? 'bg-brand-500/10' : 'hover:bg-app-bg'}`}
      >
        <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${t.unread ? 'bg-amber-500' : 'bg-transparent'}`} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={`truncate text-sm ${t.unread ? 'font-bold text-app-text' : 'font-medium text-app-text'}`}>
              {t.contactName || t.contactEmail}
            </span>
            <span className="shrink-0 text-xs text-app-text-muted">{when(t.lastAt)}</span>
          </span>
          <span className={`block truncate text-sm ${t.unread ? 'font-semibold text-app-text' : 'text-app-text'}`}>{t.subject || '(No subject)'}</span>
          <span className="block truncate text-xs text-app-text-muted">
            {t.lastDirection === 'out' ? 'You: ' : ''}{t.preview}
          </span>
          <span className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-app-text-muted">
            <span className="rounded-full bg-app-bg px-2 py-0.5">{label}</span>
            {t.count > 1 && <span className="rounded-full bg-app-bg px-2 py-0.5">{t.count} emails</span>}
            {t.customerId && <span className="rounded-full bg-app-bg px-2 py-0.5">Customer</span>}
            {t.supplierId && <span className="rounded-full bg-app-bg px-2 py-0.5">Supplier</span>}
          </span>
        </span>
      </button>
    </li>
  );
}

export default function InboxScreen({ businessId, onOpenMailboxes, onUnreadChanged }: {
  businessId: string | null;
  onOpenMailboxes?: () => void;
  /** A conversation was opened, answered or moved: count the menu badges again. */
  onUnreadChanged?: () => void;
}) {
  const overview = useLoad(() => loadInboxOverview(businessId), [businessId]);
  const [mailbox, setMailbox] = useState('');
  const [filter, setFilter] = useState<ThreadFilter>('open');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<ThreadRow[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let live = true;
    (async () => {
      setLoading(true);
      try {
        const page = await loadThreads(businessId, { mailbox, filter, search: query });
        if (!live) return;
        setRows(page);
        setMore(page.length === THREAD_PAGE);
        setError(null);
      } catch (e) {
        if (live) setError(toUserMessage(e, 'Could not load the inbox.'));
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [businessId, mailbox, filter, query, n]);

  const loadMore = async () => {
    const last = rows[rows.length - 1];
    if (!last) return;
    try {
      const page = await loadThreads(businessId, { mailbox, filter, search: query, before: last.lastAt });
      setRows((r) => [...r, ...page]);
      setMore(page.length === THREAD_PAGE);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load more.'));
    }
  };

  const readable = useMemo(() => (overview.data?.mailboxes ?? []).filter((m) => m.canRead), [overview.data]);
  const labels = useMemo(() => Object.fromEntries(readable.map((m) => [m.mailbox, m.label])), [readable]);
  const unreadIn = (box: string) => readable.filter((m) => !box || m.mailbox === box).reduce((sum, m) => sum + m.unread, 0);
  const filters: ChoiceOption<ThreadFilter>[] = [
    { id: 'open', label: 'Inbox' },
    { id: 'unread', label: 'Unread', count: unreadIn(mailbox) || undefined },
    { id: 'closed', label: 'Done' },
    { id: 'spam', label: 'Spam' },
    { id: 'all', label: 'All' },
  ];
  const changed = () => { setN((x) => x + 1); overview.reload(); onUnreadChanged?.(); };
  // Read the moment it is tapped; the counts follow once the server has recorded it.
  const open = (id: string) => {
    setRows((r) => r.map((t) => (t.id === id ? { ...t, unread: false } : t)));
    setOpenId(id);
  };

  if (overview.error) return <ErrorBox message={overview.error} onRetry={overview.reload} />;
  if (!overview.data) return <Loader label="Loading the inbox…" />;
  const { domain, canManage } = overview.data;

  const list = (
    <div className={`min-w-0 space-y-3 ${openId ? 'hidden lg:block' : ''}`}>
      <div className="grid gap-2 sm:grid-cols-[1fr_14rem] lg:grid-cols-1 xl:grid-cols-[1fr_12rem]">
        <SearchInput value={search} onChange={setSearch} placeholder="Search name, address or subject" />
        <SearchableDropdown
          items={[
            { id: '', label: 'All my mailboxes', sublabel: unreadIn('') ? `${unreadIn('')} unread` : undefined },
            ...readable.map((m) => ({ id: m.mailbox, label: m.label, sublabel: m.unread ? `${m.unread} unread` : m.address ?? undefined })),
          ]}
          selectedValue={mailbox}
          onChange={(v) => { setMailbox(v); setOpenId(null); }}
          placeholder="All my mailboxes"
          searchPlaceholder="Find a mailbox"
        />
      </div>
      <FilterChips ariaLabel="Show" value={filter} onChange={(v) => { setFilter(v); setOpenId(null); }} options={filters} />
      {error && <ErrorBox message={error} onRetry={() => setN((x) => x + 1)} />}
      {loading && rows.length === 0 && <Loader />}
      {!loading && !error && rows.length === 0 && (
        <p className="rounded-xl border border-dashed border-app-border p-6 text-center text-sm text-app-text-muted">
          {filter === 'open' ? 'Nothing waiting. New emails show here.' : 'No conversations here.'}
        </p>
      )}
      {rows.length > 0 && (
        <ul className="divide-y divide-app-border overflow-hidden rounded-xl border border-app-border bg-app-card">
          {rows.map((t) => (
            <ThreadItem key={t.id} t={t} on={t.id === openId} label={labels[t.mailbox] ?? t.mailbox} onOpen={() => open(t.id)} />
          ))}
        </ul>
      )}
      {more && <button type="button" className={secondaryClass} onClick={loadMore}>Show older</button>}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className={openId ? 'hidden lg:block' : ''}>
        <ScreenHeading
          title="Inbox"
          actions={unreadIn('') > 0 ? <CountBadge count={unreadIn('')} label={`${unreadIn('')} unread`} /> : undefined}
        >
          Replies and mail sent to {businessId ? 'your business' : 'the platform'}. Reply here.
        </ScreenHeading>
      </div>
      {!domain && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-app-text">
          <span className="min-w-0">Receiving email isn't switched on yet, so nothing new arrives here.</span>
          {canManage && onOpenMailboxes && (
            <button type="button" className={secondaryClass} onClick={onOpenMailboxes}><Mail size={14} /> Mailboxes</button>
          )}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        {list}
        <div className={`min-w-0 ${openId ? '' : 'hidden lg:block'}`}>
          {openId
            ? <ThreadView key={openId} id={openId} onBack={() => setOpenId(null)} onChanged={changed} />
            : (
              <div className="grid h-full min-h-48 place-items-center rounded-xl border border-dashed border-app-border p-6 text-center text-sm text-app-text-muted">
                Choose a conversation to read it.
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
