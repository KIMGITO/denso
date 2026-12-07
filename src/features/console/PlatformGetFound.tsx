// Console > Settings > Get found: getting the platform's own address (denso.co.ke) listed on
// Google and Bing, in order, with what each step does and how long it takes. The same shape as
// the shop's Website > Search engines > Get found (SearchDiscovery.tsx), but for the platform:
// its launch checks, its sitemap, its IndexNow key. What Google or Bing shows is recorded by the
// admin; the app never claims "listed" by itself.
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, RefreshCw, Send, XCircle } from 'lucide-react';
import { getSupabase } from '../../services/supabaseClient';
import { SupabaseService } from '../../services/supabaseService';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { CHECK_NAMES, type Check, Step, StatusPicker, type StatusRow, when } from '../website/SearchDiscovery';
import { cardClass, primaryClass, secondaryClass } from '../website/ui';
import { Loader } from '@/src/components/shared/Loader';

interface Settings {
  platform_domain: string | null;
  google_site_verification: string | null;
  bing_site_verification: string | null;
  directory_enabled: boolean;
}

/** The pages the platform's sitemap lists, in the order to inspect them in Search Console. */
const pagePaths = (directory: boolean) => ['/', '/plans', ...(directory ? ['/shops'] : []), '/terms', '/privacy', '/license'];

export default function PlatformGetFound() {
  const [s, setS] = useState<Settings | null>(null);
  const [rows, setRows] = useState<StatusRow[]>([]);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [busy, setBusy] = useState<'check' | 'indexnow' | null>(null);
  const [error, setError] = useState('');
  const toast = useNotificationStore((st) => st.showToast);

  const load = useCallback(async () => {
    const db = getSupabase();
    const [settings, status] = await Promise.all([
      db.from('platform_settings').select('platform_domain, google_site_verification, bing_site_verification, directory_enabled').maybeSingle(),
      db.from('platform_search_status').select('engine, status, detail, urls, updated_at'),
    ]);
    setS(settings.data as Settings | null);
    setRows(((status.data as Array<Omit<StatusRow, 'hostname'>> | null) ?? []).map((r) => ({ ...r, hostname: '' })));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const call = async (action: 'platform_launch_check' | 'platform_indexnow') => {
    setBusy(action === 'platform_launch_check' ? 'check' : 'indexnow');
    setError('');
    try {
      const result = await SupabaseService.callEdgeFunction('website-domain', { action }) as { checks?: Check[]; detail?: string };
      if (result.checks) setChecks(result.checks);
      if (action === 'platform_indexnow') toast('Search engines', result.detail ?? 'Sent.', undefined, 'success');
    } catch (err) {
      setError(toUserMessage(err, 'That did not work. Please try again.'));
    } finally {
      setBusy(null);
      load();
    }
  };
  const record = async (engine: 'google' | 'bing', status: string) => {
    const { error: err } = await getSupabase().rpc('platform_search_status_set', { p_engine: engine, p_status: status, p_detail: null });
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

  if (!s) return <Loader />;
  if (!s.platform_domain) {
    return (
      <section className={cardClass}>
        <h3 className="font-semibold text-app-text">Get found</h3>
        <p className="mt-1 text-sm text-app-text-muted">Set the platform domain first (Name &amp; addresses). Then this shows how search engines see it.</p>
      </section>
    );
  }
  const base = `https://${s.platform_domain}`;
  const sitemap = `${base}/sitemap.xml`;
  const rowFor = (engine: StatusRow['engine']) => rows.find((r) => r.engine === engine);
  const indexnow = rowFor('indexnow');
  const allOk = checks?.every((c) => c.ok);

  return (
    <section className={`${cardClass} space-y-5`} aria-label="Get found">
      <div>
        <h3 className="font-semibold text-app-text">Get {s.platform_domain} found on Google and Bing</h3>
        <p className="mt-0.5 text-sm text-app-text-muted">
          This is the page people reach when they search for the platform: the home page, the plans, the shop list and the terms. Search engines decide when, and whether, to list a page. Sending the sitemap only tells them where to look; the steps below make sure they can read everything.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-app-text-muted">
          <li><b className="text-app-text">Days to weeks.</b> A new site is usually read within days and listed within a few weeks. Pressing the buttons again does not make it faster.</li>
          <li><b className="text-app-text">Check what Google lists</b> by searching <span className="font-mono">site:{s.platform_domain}</span> on Google. No results means nothing is listed yet.</li>
          <li><b className="text-app-text">Each shop is separate.</b> Shops have their own Get found under Website &gt; Search engines. This one is only for {s.platform_domain}.</li>
        </ul>
      </div>

      <Step n={1} title="Launch checks" action={(
        <button type="button" className={primaryClass} disabled={busy !== null} onClick={() => call('platform_launch_check')}>
          <RefreshCw size={14} className={busy === 'check' ? 'animate-spin' : ''} /> {busy === 'check' ? 'Checking…' : 'Check live site'}
        </button>
      )}>
        <p className="text-sm text-app-text-muted">Reads the live home page, robots.txt, the sitemap and the http address, the way a search engine does. Fix anything red before the next steps.</p>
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
        {checks && !allOk && <p className="text-xs text-app-text-muted">Common causes: the platform domain's DNS is not on Cloudflare yet, or the Worker route for the domain is missing.</p>}
      </Step>

      <Step n={2} title="Google Search Console" action={(
        <a className={secondaryClass} href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">Open <ExternalLink size={14} aria-hidden /></a>
      )}>
        <p className="text-sm text-app-text-muted">Search Console is Google's free tool that shows whether your pages are read and listed. You need it to send the sitemap and to ask Google to read a page.</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-app-text-muted">
          <li>Add a property and choose <b className="text-app-text">Domain</b>. Type <span className="font-mono">{s.platform_domain}</span>.</li>
          <li>Google shows a TXT record. Add it in Cloudflare under DNS for <span className="font-mono">{s.platform_domain}</span> (name <span className="font-mono">@</span>), then press Verify. If Search Console already lists {s.platform_domain} as verified, skip this.</li>
          <li>Open <b className="text-app-text">Sitemaps</b>, paste the address below and press Submit.</li>
          <li>Open <b className="text-app-text">URL inspection</b>, paste each page below one at a time, and press <b className="text-app-text">Request indexing</b>. Start with the home page.</li>
          <li>Come back in a few days. Under <b className="text-app-text">Pages</b>, Search Console shows what is listed and why anything is not. Pick what it says below.</li>
        </ol>
        <CopyLine text={sitemap} onCopy={copy} />
        <div className="space-y-1">
          <span className="block text-xs font-medium text-app-text-muted">Pages to inspect</span>
          {pagePaths(!!s.directory_enabled).map((p) => <CopyLine key={p} text={`${base}${p === '/' ? '/' : p}`} onCopy={copy} />)}
        </div>
        <StatusPicker label="What Google shows" row={rowFor('google')} onChange={(v) => record('google', v)} />
      </Step>

      <Step n={3} title="Bing and others" action={(
        <button type="button" className={primaryClass} disabled={busy !== null} onClick={() => call('platform_indexnow')}>
          <Send size={14} /> {busy === 'indexnow' ? 'Sending…' : 'Send pages'}
        </button>
      )}>
        <p className="text-sm text-app-text-muted">
          IndexNow tells Bing, Yandex and other search engines about every page in the sitemap at once. Google does not use it. In <a className="font-semibold text-amber-600" href="https://www.bing.com/webmasters" target="_blank" rel="noopener noreferrer">Bing Webmaster Tools <ExternalLink size={11} className="inline" aria-hidden /></a> choose <b className="text-app-text">Import from Google Search Console</b> to add the site without a second verification.
        </p>
        {indexnow && <p className="text-xs text-app-text-muted">IndexNow: {indexnow.status === 'error' ? 'Problem' : 'Sent'}, {when(indexnow.updated_at)}{indexnow.detail ? `: ${indexnow.detail}` : ''}</p>}
        <StatusPicker label="What Bing shows" row={rowFor('bing')} onChange={(v) => record('bing', v)} />
      </Step>

      <Step n={4} title="If a page is not listed">
        <ul className="list-disc space-y-1 pl-5 text-sm text-app-text-muted">
          <li><b className="text-app-text">Discovered, not read yet:</b> Google knows the page and has not visited. Wait; ask for indexing once.</li>
          <li><b className="text-app-text">Read, not listed:</b> Google visited and chose not to list it yet. Pages with little text, or that repeat another page, wait the longest. Add useful words, then ask again after a week.</li>
          <li><b className="text-app-text">Noindex:</b> the page tells Google not to list it. The launch check shows this in red.</li>
          <li><b className="text-app-text">Shop list (/shops):</b> only appears while the shop directory is switched on in Name &amp; addresses.</li>
        </ul>
      </Step>
      {error && <p className="text-sm font-semibold text-red-500">{error}</p>}
    </section>
  );
}

function CopyLine({ text, onCopy }: { text: string; onCopy: (t: string) => void }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-app-border bg-app-bg px-3 py-2">
      <span className="min-w-0 flex-1 truncate font-mono text-sm text-app-text">{text}</span>
      <button type="button" className={`${secondaryClass} !w-auto shrink-0 whitespace-nowrap`} onClick={() => onCopy(text)}>
        <Copy size={14} /> Copy
      </button>
    </div>
  );
}
