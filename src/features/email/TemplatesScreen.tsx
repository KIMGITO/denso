// Template library: every email, grouped by what it's about, searchable, with whether it goes,
// whether its words were changed, and when. Opening one shows the editor and preview.
import React, { useMemo, useState } from 'react';
import { ChevronRight, Paperclip } from 'lucide-react';
import { SearchInput } from '../../components/shared/Input';
import { FilterChips } from '../../components/shared/Choice';
import { ScreenHeading } from '../marketing/shared';
import type { EmailCategory, EmailKindInfo } from '../../services/emailAdmin';
import { CATEGORY_LABELS, when } from './labels';

type Filter = 'all' | EmailCategory;

export function OnBadge({ info }: { info: EmailKindInfo }) {
  if (info.mandatory) return <span className="rounded-full bg-slate-500/15 px-2 py-0.5 text-[11px] font-semibold text-app-text-muted">Always sent</span>;
  return info.enabled
    ? <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">On</span>
    : <span className="rounded-full bg-slate-500/10 px-2 py-0.5 text-[11px] font-semibold text-app-text-muted">Off</span>;
}

export default function TemplatesScreen({ kinds, onOpen, platform }: { kinds: EmailKindInfo[]; onOpen: (kind: string) => void; platform: boolean }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const categories = useMemo(() => [...new Set(kinds.map((k) => k.category))], [kinds]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return kinds.filter((k) => (filter === 'all' || k.category === filter) &&
      (!q || `${k.label} ${k.description} ${k.trigger}`.toLowerCase().includes(q)));
  }, [kinds, query, filter]);

  return (
    <div className="space-y-4">
      <ScreenHeading title="Templates">
        {platform
          ? 'Emails people get from the platform itself: sign-in codes, security notices, invitations and subscription.'
          : 'Every email your business sends. Change the words; the amounts, items and dates always come from the record.'}
      </ScreenHeading>
      <div className="space-y-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search emails" />
        <FilterChips
          ariaLabel="Category"
          value={filter}
          onChange={setFilter}
          options={[{ id: 'all' as Filter, label: 'All', count: kinds.length },
            ...categories.map((c) => ({ id: c as Filter, label: CATEGORY_LABELS[c], count: kinds.filter((k) => k.category === c).length }))]}
        />
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-app-border p-6 text-center text-sm text-app-text-muted">
          No email matches "{query}". Try a word like invoice, receipt or invitation.
        </p>
      ) : (
        <ul className="divide-y divide-app-border overflow-hidden rounded-xl border border-app-border bg-app-card">
          {shown.map((k) => (
            <li key={k.kind}>
              <button type="button" onClick={() => onOpen(k.kind)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-app-bg">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-app-text">{k.label}</span>
                    <OnBadge info={k} />
                    {k.override && <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-[11px] font-semibold text-app-text">Your wording</span>}
                    {k.attachment === 'pdf' && <span className="inline-flex items-center gap-1 text-[11px] text-app-text-muted"><Paperclip size={12} /> PDF</span>}
                  </div>
                  <p className="mt-0.5 text-sm text-app-text-muted">{k.description}</p>
                  <p className="mt-0.5 text-xs text-app-text-muted">
                    {k.trigger} To: {k.recipient}.
                    {k.updatedAt ? ` Changed ${when(k.updatedAt)}.` : ''}
                    {k.sent30 > 0 ? ` ${k.sent30.toLocaleString()} sent in 30 days.` : ''}
                    {k.failed30 > 0 ? ` ${k.failed30.toLocaleString()} failed.` : ''}
                  </p>
                </div>
                <ChevronRight size={18} className="shrink-0 text-app-text-muted" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
