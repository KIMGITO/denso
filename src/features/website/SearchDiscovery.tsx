// Website > Search engines > Get found: what is live now, not the draft (20261226001).
//   1. Launch checks: the website-domain function reads the live home page, robots.txt,
//      sitemap.xml and the http address, and says what works. Nothing is assumed.
//   2. Google Search Console and Bing Webmaster Tools: the steps, with the shop's own sitemap
//      address to paste. The shop records what they show; the app never claims a page is listed.
//   3. IndexNow (Bing, Yandex and others): sends the sitemap's pages. "Sent" is not "listed".
import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, RefreshCw, Send, XCircle } from 'lucide-react';
import SearchableDropdown from '../../components/SearchableDropdown';
import { getSupabase } from '../../services/supabaseClient';
import { SupabaseService } from '../../services/supabaseService';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { cardClass, primaryClass, secondaryClass } from './ui';

export type Engine = 'google' | 'bing' | 'indexnow';
type SearchStatus = 'not_submitted' | 'submitted' | 'discovered' | 'crawled' | 'indexed' | 'excluded' | 'error';

export interface StatusRow {
  hostname: string;
  engine: Engine;
  status: SearchStatus;
  detail: string | null;
  urls: number | null;
  updated_at: string;
}

export interface Check {
  id: 'https' | 'http_redirect' | 'canonical' | 'indexable' | 'robots' | 'sitemap';
  ok: boolean;
  detail: string;
}

export const CHECK_NAMES: Record<Check['id'], string> = {
  https: 'Opens over https',
  http_redirect: 'http:// goes to https://',
  canonical: 'Pages name the home address',
  indexable: 'Search engines may list it',
  robots: 'robots.txt is right',
  sitemap: 'Sitemap lists the pages',
};

/** The words Search Console and Bing use, in the order a page moves through them. */
export const STATUSES: { id: SearchStatus; label: string; sublabel: string }[] = [
  { id: 'not_submitted', label: 'Not sent yet', sublabel: 'The sitemap has not been given to this search engine' },
  { id: 'submitted', label: 'Sitemap sent', sublabel: 'Given to the search engine; nothing read yet' },
  { id: 'discovered', label: 'Discovered', sublabel: 'Found, not read yet ("Discovered - currently not indexed")' },
  { id: 'crawled', label: 'Read, not listed', sublabel: '"Crawled - currently not indexed"' },
  { id: 'indexed', label: 'Listed', sublabel: 'Pages show as indexed' },
  { id: 'excluded', label: 'Left out', sublabel: 'The search engine chose not to list some pages' },
  { id: 'error', label: 'Problem', sublabel: 'The search engine reports an error' },
];
const statusLabel = (s: SearchStatus | undefined) => STATUSES.find((x) => x.id === s)?.label ?? 'Not sent yet';

export const when = (iso: string) => new Date(iso).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function SearchDiscovery({ businessId, hidden }: { businessId: string; hidden: boolean }) {
  const [home, setHome] = useState<string | null>(null);
  const [rows, setRows] = useState<StatusRow[]>([]);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [busy, setBusy] = useState<'check' | 'indexnow' | null>(null);
  const [error, setError] = useState('');
  const toast = useNotificationStore((s) => s.showToast);

  const load = useCallback(async () => {
    const db = getSupabase();
    const [info, status] = await Promise.all([
      db.rpc('website_address_info', { p_business_id: businessId }),
      db.from('website_search_status').select('hostname, engine, status, detail, urls, updated_at').eq('business_id', businessId),
    ]);
    setHome((info.data as { home?: string | null } | null)?.home ?? null);
    setRows((status.data as StatusRow[] | null) ?? []);
  }, [businessId]);
  useEffect(() => {
    load();
  }, [load]);

  const call = async (action: 'launch_check' | 'indexnow') => {
    setBusy(action === 'launch_check' ? 'check' : 'indexnow');
    setError('');
    try {
      const result = await SupabaseService.callEdgeFunction('website-domain', { action, businessId }) as { checks?: Check[]; detail?: string };
      if (result.checks) setChecks(result.checks);
      if (action === 'indexnow') toast('Search engines', result.detail ?? 'Sent.', undefined, 'success');
    } catch (err) {
      setError(toUserMessage(err, 'That did not work. Please try again.'));
    } finally {
      setBusy(null);
      load();
    }
  };
  const record = async (engine: 'google' | 'bing', status: string) => {
    const { error: err } = await getSupabase().rpc('website_search_status_set', {
      p_business_id: businessId, p_hostname: home, p_engine: engine, p_status: status, p_detail: null,
    });
    if (err) setError(toUserMessage(err, 'Could not save.'));
    load();
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      toast('Copied', text, undefined, 'success');
    } catch {
      // Copying isn't allowed here; the text is on screen to select.
    }
  };

  if (!home) {
    return (
      <section className={cardClass}>
        <h3 className="font-semibold text-app-text">Get found</h3>
        <p className="mt-1 text-sm text-app-text-muted">Set a website name in Address and publishing first. Then this shows how search engines see the website.</p>
      </section>
    );
  }
  const base = `https://${home}`;
  const sitemap = `${base}/sitemap.xml`;
  const rowFor = (engine: Engine) => rows.find((r) => r.engine === engine && r.hostname === home);
  const indexnow = rowFor('indexnow');
  const allOk = checks?.every((c) => c.ok);

  return (
    <section className={`${cardClass} space-y-5`} aria-label="Get found">
      <div>
        <h3 className="font-semibold text-app-text">Get found</h3>
        <p className="mt-0.5 text-sm text-app-text-muted">
          For the live website at <span className="font-mono text-app-text">{home}</span>. Search engines decide when, and whether, to list pages; sending the sitemap only tells them where to look.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-app-text-muted">
          <li><b className="text-app-text">Days to weeks.</b> A new website is usually read within days and listed within a few weeks. Pressing the buttons again does not make it faster.</li>
          <li><b className="text-app-text">Check what is listed</b> by searching <span className="font-mono">site:{home}</span> on Google. No results means nothing is listed yet.</li>
          <li><b className="text-app-text">Sent is not listed.</b> This page only says "Listed" after you choose it from what Search Console shows.</li>
        </ul>
        {hidden && <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-app-text">Search engines are asked not to list this website (Who can find it, above). Turn that off and publish first.</p>}
      </div>

      <Step n={1} title="Launch checks" action={(
        <button type="button" className={primaryClass} disabled={busy !== null} onClick={() => call('launch_check')}>
          <RefreshCw size={14} className={busy === 'check' ? 'animate-spin' : ''} /> {busy === 'check' ? 'Checking…' : 'Check live site'}
        </button>
      )}>
        {!checks && <p className="text-sm text-app-text-muted">Reads the live home page, robots.txt, sitemap and the http address.</p>}
        {checks && (
          <ul className="divide-y divide-app-border rounded-lg border border-app-border">
            {checks.map((c) => (
              <li key={c.id} className="flex items-start gap-2 px-3 py-2 text-sm">
                {c.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" aria-label="Works" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-red-500" aria-label="Problem" />}
                <span className="min-w-0"><span className="font-medium text-app-text">{CHECK_NAMES[c.id]}</span><span className="block text-xs text-app-text-muted">{c.detail}</span></span>
              </li>
            ))}
          </ul>
        )}
        {checks && !allOk && <p className="text-xs text-app-text-muted">Fix the red ones before sending the sitemap. A new own address can take a few minutes to get its certificate.</p>}
      </Step>

      <Step n={2} title="Google Search Console" action={(
        <a className={secondaryClass} href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">
          Open <ExternalLink size={14} aria-hidden />
        </a>
      )}>
        <p className="text-sm text-app-text-muted">Search Console is Google's free tool. It shows whether Google has read your pages, and lets you send the sitemap and ask Google to read a page.</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-app-text-muted">
          <li>Add a property.</li>
          <li>Own domain: choose "Domain" and add the TXT record Google shows at your domain company. Free address: choose "URL prefix" with <span className="font-mono">{base}/</span> and the "HTML tag" method; paste the code above under Verification codes, save and publish, then press Verify.</li>
          <li>In Sitemaps, add the sitemap address below.</li>
          <li>Use "URL inspection" on your home page and one product, and press "Request indexing" for each.</li>
          <li>Come back in a few days and note what the Pages report says.</li>
        </ol>
        <div className="flex items-center gap-2 rounded-lg border border-app-border bg-app-bg px-3 py-2">
          <span className="min-w-0 flex-1 truncate font-mono text-sm text-app-text">{sitemap}</span>
          <button type="button" className={`${secondaryClass} !w-auto shrink-0 whitespace-nowrap`} onClick={() => copy(sitemap)}>
            <Copy size={14} /> Copy
          </button>
        </div>
        <StatusPicker label="What Google shows" row={rowFor('google')} onChange={(v) => record('google', v)} />
      </Step>

      <Step n={3} title="Bing and others" action={(
        <button type="button" className={primaryClass} disabled={busy !== null || hidden} onClick={() => call('indexnow')}>
          <Send size={14} /> {busy === 'indexnow' ? 'Sending…' : 'Send pages'}
        </button>
      )}>
        <p className="text-sm text-app-text-muted">
          IndexNow tells Bing, Yandex and other search engines about every page in your sitemap at once. In <a className="font-semibold text-amber-600" href="https://www.bing.com/webmasters" target="_blank" rel="noopener noreferrer">Bing Webmaster Tools <ExternalLink size={11} className="inline" aria-hidden /></a> you can also import your site from Google Search Console.
        </p>
        {indexnow && (
          <p className="text-xs text-app-text-muted">
            IndexNow: {indexnow.status === 'error' ? 'Problem' : 'Sent'}, {when(indexnow.updated_at)}{indexnow.detail ? `: ${indexnow.detail}` : ''}
          </p>
        )}
        <StatusPicker label="What Bing shows" row={rowFor('bing')} onChange={(v) => record('bing', v)} />
      </Step>
      {error && <p className="text-sm font-semibold text-red-500">{error}</p>}
    </section>
  );
}

/** One numbered step: title on the left, its button pinned right on the same line. */
export function Step({ n, title, action, children }: { n: number; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-3 rounded-lg border border-app-border p-3 sm:p-4">
      <div className="flex flex-nowrap items-center justify-between gap-3">
        <h4 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-app-text">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-500/15 text-xs font-bold text-app-text">{n}</span>
          <span className="truncate">{title}</span>
        </h4>
        {action && <div className="flex shrink-0 whitespace-nowrap">{action}</div>}
      </div>
      {children}
    </div>
  );
}

export function StatusPicker({ label, row, onChange }: { label: string; row: StatusRow | undefined; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <span className="block text-sm font-medium text-app-text">{label}</span>
      <SearchableDropdown items={STATUSES} selectedValue={row?.status ?? 'not_submitted'} onChange={onChange} placeholder={label} />
      {row && <p className="text-xs text-app-text-muted">{statusLabel(row.status)}, noted {when(row.updated_at)}.</p>}
    </div>
  );
}
