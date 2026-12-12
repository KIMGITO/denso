// "Search all": one box over every screen and record of the console.
import { useEffect, useMemo, useState } from 'react';
import { getSupabase } from '../../services/supabaseClient';
import { loadProblemReports } from '../../services/problemReportService';
import { FormSheet } from '../../components/shared/FormSheet';
import { SearchInput } from '../../components/shared/Input';
import { Loader } from '@/src/components/shared/Loader';
import { Note } from './common';
import { EMPTY_SEARCH_DATA, searchConsole, type SearchData, type SearchHit } from './search';

/** Loads what can be searched. A source that fails is left out and said so, not shown as empty. */
async function loadSearchData(): Promise<{ data: SearchData; failed: boolean }> {
  const sb = getSupabase();
  const rows = async <T,>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
    const { data, error } = await q;
    if (error) throw error;
    return (data as T[]) ?? [];
  };
  const results = await Promise.allSettled([
    rows<SearchData['companies'][number]>(sb.rpc('platform_tenants')),
    rows<SearchData['payments'][number]>(sb.from('platform_payments').select('*').is('voided_at', null).order('paid_on', { ascending: false }).limit(1000)),
    rows<SearchData['requests'][number]>(sb.rpc('platform_requests', { p_include_decided: true })),
    loadProblemReports(null, null),
    rows<SearchData['messages'][number]>(sb.from('support_messages').select('*').order('created_at', { ascending: false }).limit(500)),
  ]);
  const value = <T,>(r: PromiseSettledResult<T[]>): T[] => (r.status === 'fulfilled' ? r.value : []);
  const [companies, payments, requests, problems, messages] = results;
  return {
    data: {
      companies: value(companies),
      payments: value(payments),
      requests: value(requests),
      problems: value(problems),
      messages: value(messages),
    },
    failed: results.some((r) => r.status === 'rejected'),
  };
}

export default function ConsoleSearch({ onPick, onClose }: { onPick: (hit: SearchHit) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [data, setData] = useState<SearchData>(EMPTY_SEARCH_DATA);
  const [state, setState] = useState<'loading' | 'ready' | 'partial'>('loading');
  useEffect(() => {
    let alive = true;
    void loadSearchData().then((r) => {
      if (!alive) return;
      setData(r.data);
      setState(r.failed ? 'partial' : 'ready');
    });
    return () => { alive = false; };
  }, []);

  const hits = useMemo(() => searchConsole(query, data), [query, data]);
  const groups = Array.from(new Set(hits.map((h) => h.group)));

  return (
    <FormSheet title="Search all" onClose={onClose} wide>
      <form onSubmit={(e) => { e.preventDefault(); if (hits[0]) onPick(hits[0]); }}>
        <SearchInput autoFocus value={query} onChange={setQuery} placeholder="Company, payment code, email, screen..." />
      </form>
      {state === 'loading' && <Loader />}
      {state === 'partial' && <Note tone="warn">Some records couldn't be loaded, so results may be missing. Check the connection and search again.</Note>}
      <div className="min-h-[40dvh] space-y-3">
        {!query.trim() && <p className="text-xs text-app-text-muted">Searches screens, companies, requests, payments, problem reports and messages.</p>}
        {query.trim() && state !== 'loading' && hits.length === 0 && <p className="text-sm text-app-text-muted">Nothing matches.</p>}
        {groups.map((group) => (
          <section key={group}>
            <h4 className="pb-1 text-[11px] font-bold text-app-text-muted">{group}</h4>
            <ul className="space-y-1">
              {hits.filter((h) => h.group === group).map((h) => (
                <li key={h.key}>
                  <button type="button" onClick={() => onPick(h)} className="w-full min-h-11 rounded-xl px-3 py-2 text-left hover:bg-app-bg cursor-pointer">
                    <span className="block truncate text-sm font-semibold">{h.title}</span>
                    <span className="block truncate text-[11px] text-app-text-muted">{h.subtitle}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </FormSheet>
  );
}
