// Compose: emails people write themselves, to workers (a business) or to company owners (the
// platform). Lists drafts, templates, scheduled and sent emails; opens the editor or the results.
import { useState } from 'react';
import { ChevronRight, PenLine, Trash2 } from 'lucide-react';
import { FilterChips } from '../../components/shared/Choice';
import { Loader } from '../../components/shared/Loader';
import { SwipeRow } from '../../components/shared/SwipeRow';
import { appDialog } from '../../components/AppDialog';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { ErrorBox, ScreenHeading, primaryClass, useLoad } from '../marketing/shared';
import { deleteBroadcast, forPeople, loadBroadcast, loadBroadcasts, type BroadcastFields, type BroadcastRow } from '../../services/emailBroadcasts';
import { when } from './labels';
import ComposeEditor, { NEW_EMAIL } from './compose/ComposeEditor';
import SentDetail from './compose/SentDetail';

type Tab = 'draft' | 'template' | 'scheduled' | 'sent';
type Open = { view: 'edit'; id: string | null; start: BroadcastFields } | { view: 'sent'; id: string } | null;

const EMPTY: Record<Tab, string> = {
  draft: 'No drafts. Press New email to write one.',
  template: 'No templates. Save an email as a template to use it again.',
  scheduled: 'Nothing set to go later.',
  sent: 'Nothing sent yet.',
};
const tabOf = (b: BroadcastRow): Tab => (b.status === 'cancelled' ? 'sent' : b.status);

function about(b: BroadcastRow): string {
  switch (b.status) {
    case 'scheduled': return `Goes ${when(b.sendAt)}`;
    case 'cancelled': return 'Not sent: the company was suspended or the branch closed';
    case 'sent': return [`Sent ${when(b.sentAt)} to ${forPeople(b.people)}`, b.delivered ? `${b.delivered} delivered` : '', b.opened ? `${b.opened} opened` : '', b.problems ? `${b.problems} failed` : ''].filter(Boolean).join(', ');
    default: return `Changed ${when(b.updatedAt)}${b.createdBy ? `, by ${b.createdBy}` : ''}`;
  }
}

export default function ComposeScreen({ businessId }: { businessId: string | null }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const { data, error, reload } = useLoad(() => loadBroadcasts(businessId), [businessId]);
  const [tab, setTab] = useState<Tab>('draft');
  const [open, setOpen] = useState<Open>(null);
  const back = () => { setOpen(null); reload(); };

  if (open?.view === 'edit') {
    return (
      <ComposeEditor
        key={open.id ?? 'new'}
        businessId={businessId}
        id={open.id}
        start={open.start}
        onClose={back}
        onSent={(later) => { setTab(later ? 'scheduled' : 'sent'); back(); }}
      />
    );
  }
  if (open?.view === 'sent') {
    return <SentDetail id={open.id} onClose={back} onAgain={(start) => setOpen({ view: 'edit', id: null, start })} onChanged={reload} />;
  }

  const show = async (b: BroadcastRow) => {
    if (tabOf(b) === 'sent' || b.status === 'scheduled') { setOpen({ view: 'sent', id: b.id }); return; }
    try {
      const f = await loadBroadcast(b.id);
      // A template starts a new email; the template itself stays as it is.
      setOpen({ view: 'edit', id: b.status === 'draft' ? b.id : null, start: { subject: f.subject, blocks: f.blocks, audience: f.audience } });
    } catch (e) {
      showToast('Email', toUserMessage(e, 'The email could not be opened.'), undefined, 'error');
    }
  };
  const remove = async (b: BroadcastRow) => {
    const what = b.status === 'template' ? 'template' : 'draft';
    if (!(await appDialog.confirm({ title: `Delete this ${what}?`, message: b.name || b.subject || 'No subject', confirmLabel: 'Delete', cancelLabel: 'Go back', destructive: true }))) return;
    try {
      await deleteBroadcast(b.id);
      reload();
    } catch (e) {
      showToast('Email', toUserMessage(e, `The ${what} could not be deleted.`), undefined, 'error');
    }
  };

  const rows = (data ?? []).filter((b) => tabOf(b) === tab);
  const count = (t: Tab) => (data ?? []).filter((b) => tabOf(b) === t).length || undefined;
  return (
    <div className="space-y-4">
      <ScreenHeading
        title="Compose"
        actions={<button type="button" className={primaryClass} onClick={() => setOpen({ view: 'edit', id: null, start: NEW_EMAIL })}><PenLine size={15} /> New email</button>}
      >
        {businessId ? 'Write to the people who work here.' : 'Write to the owners of the companies on the platform.'}
      </ScreenHeading>
      <FilterChips<Tab>
        ariaLabel="Show"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'draft', label: 'Drafts', count: count('draft') }, { id: 'template', label: 'Templates', count: count('template') },
          { id: 'scheduled', label: 'Scheduled', count: count('scheduled') }, { id: 'sent', label: 'Sent' },
        ]}
      />
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!data && !error && <Loader label="Loading emails…" />}
      {data && rows.length === 0 && <p className="rounded-xl border border-dashed border-app-border p-6 text-center text-sm text-app-text-muted">{EMPTY[tab]}</p>}
      {rows.length > 0 && (
        <ul className="divide-y divide-app-border overflow-hidden rounded-xl border border-app-border bg-app-card">
          {rows.map((b) => {
            const canDelete = b.status === 'draft' || b.status === 'template';
            return (
              <li key={b.id}>
                <SwipeRow title={b.name || b.subject || 'No subject'} actions={canDelete ? [{ label: 'Delete', icon: <Trash2 size={18} />, tone: 'red', onClick: () => void remove(b) }] : []}>
                  <div className="flex items-center bg-app-card">
                    <button type="button" onClick={() => void show(b)} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition hover:bg-app-bg cursor-pointer">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-app-text">{b.name || b.subject || 'No subject'}</span>
                        <span className="block truncate text-xs text-app-text-muted">{about(b)}</span>
                      </span>
                      <ChevronRight size={18} className="shrink-0 text-app-text-muted" />
                    </button>
                    {canDelete && (
                      <button type="button" onClick={() => void remove(b)} aria-label="Delete" title="Delete" className="mr-2 hidden size-9 shrink-0 place-items-center rounded-lg text-app-text-muted hover:bg-red-500/10 hover:text-red-600 cursor-pointer sm:grid">
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </SwipeRow>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
