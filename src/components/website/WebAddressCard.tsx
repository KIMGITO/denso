// src/components/website/WebAddressCard.tsx
// Website > Address and publishing: where the shop lives on the web (SaaS step 6, 20261204004;
// several own addresses and a chosen home since 20261226001).
// The free address is <website name>.<platform domain>; the name can change twice a year and the
// old address forwards for 90 days. Companies with "Own web address" (Pro Plus, or a Pro add-on)
// add up to five own addresses through the website-domain edge function (Cloudflare for SaaS).
// One address is the home: every other address forwards there (301), and search engines are
// given only the home in canonical links and sitemaps.

import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, Copy, ExternalLink, Globe, Home, RefreshCw, Trash2 } from 'lucide-react';
import { getSupabase } from '../../services/supabaseClient';
import { SupabaseService } from '../../services/supabaseService';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { branchLink, isApexHost, partnerHost, registeredDomain, shortName } from '../../utils/domains';
import { TextInput } from '../shared/Input';

interface DnsRecord {
  type: string;
  name: string;
  value: string;
  record?: string;
  status?: string;
  priority?: number;
}

export interface OwnAddress {
  hostname: string;
  status: 'pending' | 'active' | 'failed';
  is_primary: boolean;
  /** Cloudflare's words for the address (DNS) and its certificate (SSL). */
  hostname_status: string | null;
  ssl_status: string | null;
  dns_records: DnsRecord[];
  last_error: string | null;
  checked_at: string | null;
  active_since: string | null;
}

export interface EmailDomainInfo {
  domain: string;
  status: string;
  records: DnsRecord[];
  last_error: string | null;
  checked_at: string | null;
  verified_at: string | null;
}

export interface WebAddressInfo {
  /** False for a branch of a company: the company's address belongs to its main branch. */
  is_main?: boolean;
  company_home?: string | null;
  store_key?: string | null;
  slug: string | null;
  platform_domain: string | null;
  address: string | null;
  home: string | null;
  prefer_subdomain?: boolean;
  open: boolean;
  orders_open: boolean;
  changes_left: number | null;
  next_change_at: string | null;
  old_names: { slug: string; until: string }[];
  own_domain_allowed: boolean;
  domain_target: string | null;
  max_domains?: number;
  domains?: OwnAddress[];
  domain: OwnAddress | null;
  indexnow_key?: string;
  email_domain?: EmailDomainInfo | null;
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
const when = (iso: string) => new Date(iso).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const STATUS: Record<OwnAddress['status'], [string, string]> = {
  active: ['Working', 'bg-emerald-500/15 text-emerald-600'],
  pending: ['Waiting for your DNS', 'bg-amber-500/15 text-amber-600'],
  failed: ['Not working', 'bg-red-500/15 text-red-500'],
};

/** Cloudflare's certificate states in plain words. */
const SSL_WORDS: Record<string, string> = {
  initializing: 'Starting',
  pending_validation: 'Waiting for your DNS',
  pending_issuance: 'Being issued',
  pending_deployment: 'Being installed',
  active: 'Active',
  expired: 'Expired',
  deleted: 'Removed',
};
const DNS_WORDS: Record<string, string> = {
  pending: 'Not found yet',
  active: 'Found',
  moved: 'Points elsewhere',
  blocked: 'Blocked',
  deleted: 'Removed',
};
// Underscores in Cloudflare's words. Matches the "_" in "pending_validation"; nothing in "active".
// https://regex101.com/?flavor=javascript&regex=_&flags=g&testString=pending_validation%0Aactive
const UNDERSCORES = /_/g;
const words = (map: Record<string, string>, value: string | null) => (value ? map[value] ?? value.replace(UNDERSCORES, ' ') : 'Not checked');

/** What the owner has to do next for one address, in one sentence. */
function nextStep(d: OwnAddress): string | null {
  if (d.status === 'active') return null;
  if (d.hostname_status === 'moved') return 'CNAME points elsewhere. Point it back, then check.';
  if (d.hostname_status === 'blocked') return 'This address was blocked. Contact us.';
  if (d.ssl_status && d.ssl_status !== 'active' && d.hostname_status === 'active') return 'Address found. The https certificate takes minutes.';
  return 'Add the records at your domain company. Delete any old record with the same name first.';
}

const buttonClass = 'inline-flex min-h-9 items-center gap-1 rounded-lg border border-app-border px-3 py-1.5 text-sm font-semibold text-app-text hover:bg-app-bg disabled:opacity-60';

/**
 * The records to add at the domain company. With `domain`, each name also shows its short form
 * ("www"), which most domain companies want: they add the domain themselves.
 */
export function DnsTable({ records, onCopy, domain }: { records: DnsRecord[]; onCopy: (text: string) => void; domain?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-app-text-muted">
            <th className="py-1 pr-2 font-medium">Type</th>
            <th className="py-1 pr-2 font-medium">Name</th>
            <th className="py-1 pr-2 font-medium">Value</th>
            {records.some((r) => r.status) && <th className="py-1 font-medium">Found</th>}
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={`${r.type}${r.name}${r.value}`} className="border-t border-app-border/50 align-top text-app-text">
              <td className="py-1.5 pr-2 font-semibold">{r.type}{r.priority != null ? ` ${r.priority}` : ''}</td>
              <td className="py-1.5 pr-2 font-mono break-all">
                {r.name}{' '}
                <button type="button" onClick={() => onCopy(r.name)} aria-label={`Copy name ${r.name}`} className="inline-flex align-middle text-app-text-muted hover:text-app-text"><Copy size={12} /></button>
                {domain && shortName(r.name, domain) !== r.name && (
                  <span className="block text-app-text-muted">
                    or just <span className="text-app-text">{shortName(r.name, domain)}</span>{' '}
                    <button type="button" onClick={() => onCopy(shortName(r.name, domain))} aria-label={`Copy short name ${shortName(r.name, domain)}`} className="inline-flex align-middle hover:text-app-text"><Copy size={12} /></button>
                  </span>
                )}
              </td>
              <td className="py-1.5 pr-2 font-mono break-all">
                {r.value}{' '}
                <button type="button" onClick={() => onCopy(r.value)} aria-label="Copy value" className="inline-flex align-middle text-app-text-muted hover:text-app-text"><Copy size={12} /></button>
              </td>
              {records.some((x) => x.status) && <td className="py-1.5">{r.status === 'verified' ? 'Yes' : 'Not yet'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AddressRow({ d, target, busy, onCheck, onPrimary, onRemove, onCopy }: {
  d: OwnAddress;
  target: string | null;
  busy: boolean;
  onCheck: () => void;
  onPrimary: () => void;
  onRemove: () => void;
  onCopy: (text: string) => void;
}) {
  const [open, setOpen] = useState(d.status !== 'active');
  const [confirming, setConfirming] = useState(false);
  const step = nextStep(d);
  const apex = isApexHost(d.hostname);
  return (
    <li className="rounded-lg border border-app-border p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <a href={`https://${d.hostname}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-app-text break-all hover:underline">
          {d.hostname} <ExternalLink size={12} aria-hidden />
        </a>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[d.status][1]}`}>{STATUS[d.status][0]}</span>
        {d.is_primary && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400">Home</span>}
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-4">
        <div><dt className="text-app-text-muted">Address (DNS)</dt><dd className="text-app-text">{words(DNS_WORDS, d.hostname_status)}</dd></div>
        <div><dt className="text-app-text-muted">Certificate (https)</dt><dd className="text-app-text">{words(SSL_WORDS, d.ssl_status)}</dd></div>
        <div><dt className="text-app-text-muted">Last checked</dt><dd className="text-app-text">{d.checked_at ? when(d.checked_at) : 'Never'}</dd></div>
        <div><dt className="text-app-text-muted">Working since</dt><dd className="text-app-text">{d.active_since ? day(d.active_since) : '-'}</dd></div>
      </dl>
      {step && <p className="text-sm text-app-text">{step}</p>}
      {d.last_error && <p className="text-xs text-red-500">{d.last_error}</p>}
      {d.is_primary && d.status !== 'active' && (
        <p className="text-xs text-app-text-muted">It becomes home once it works.</p>
      )}
      {d.dns_records.length > 0 && (
        <div>
          <div className="flex justify-end"><button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-1 text-xs font-semibold text-app-text-muted hover:text-app-text">
            <ChevronDown size={14} className={open ? 'rotate-180' : ''} aria-hidden /> DNS instructions
          </button></div>
          {open && (
            <div className="mt-2 space-y-2">
              <p className="text-xs text-app-text-muted">
                Add these at your domain company, under DNS. On Cloudflare, set each to DNS only (grey cloud).
              </p>
              {apex && target && (
                <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-app-text">
                  {d.hostname} is a bare domain. Many domain companies can't point it with a CNAME. If yours can't,
                  remove it here, connect www.{d.hostname} instead, and forward {d.hostname} to it at your domain company.
                </p>
              )}
              <DnsTable records={d.dns_records} onCopy={onCopy} domain={registeredDomain(d.hostname)} />
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2 justify-end">
        <button type="button" disabled={busy} onClick={onCheck} className={buttonClass}><RefreshCw size={14} /> Check now</button>
        {!d.is_primary && <button type="button" disabled={busy} onClick={onPrimary} className={buttonClass}><Home size={14} /> Make home</button>}
        {confirming ? (
          <>
            <button type="button" disabled={busy} onClick={onRemove} className={`${buttonClass} text-red-500`}><Trash2 size={14} /> Yes, remove</button>
            <button type="button" onClick={() => setConfirming(false)} className={buttonClass}>Keep it</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => setConfirming(true)} className={`${buttonClass} text-red-500`}><Trash2 size={14} /> Remove</button>
        )}
      </div>
    </li>
  );
}

export default function WebAddressCard({ businessId, reloadKey }: { businessId: string; reloadKey?: number }) {
  const [info, setInfo] = useState<WebAddressInfo | null>(null);
  const [error, setError] = useState('');
  const [hostname, setHostname] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useNotificationStore((s) => s.showToast);

  const load = useCallback(async () => {
    const { data, error: err } = await getSupabase().rpc('website_address_info', { p_business_id: businessId });
    // Older database without addresses yet: the card stays hidden.
    setInfo(err ? null : (data as WebAddressInfo));
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const run = async (work: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setError('');
    try {
      await work();
      toast('Web address', ok, undefined, 'success');
    } catch (err) {
      setError(toUserMessage(err, 'That did not work. Please try again.'));
    } finally {
      setBusy(false);
      load();
    }
  };
  const domainCall = (action: 'add' | 'check' | 'remove', host: string | undefined, ok: string) =>
    run(() => SupabaseService.callEdgeFunction('website-domain', { action, businessId, hostname: host }), ok);
  const setHome = (host: string | null) =>
    run(async () => {
      const { error: err } = await getSupabase().rpc('website_domain_set_primary', { p_business_id: businessId, p_hostname: host });
      if (err) throw err;
    }, 'Home address changed. Other addresses now forward there.');

  if (!info) return null;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      toast('Copied', '', undefined, 'success');
    } catch {
      // Copying isn't allowed here; the text is on screen to select.
    }
  };
  const domains = info.domains ?? (info.domain ? [info.domain] : []);
  const max = info.max_domains ?? 1;
  const typed = hostname.trim();
  const suggestion = domains.length ? null : partnerHost(typed);
  const freeIsHome = !!info.address && info.home === info.address;

  if (info.is_main === false) {
    const link = branchLink(info);
    return (
      <section className="rounded-xl border border-app-border bg-app-card p-4 space-y-3">
        <h3 className="flex items-center gap-2 font-bold text-app-text"><Globe size={16} /> Web address</h3>
        <p className="text-sm text-app-text">
          Part of your company's website{info.company_home ? <> at <span className="font-semibold break-all">{info.company_home}</span></> : null}.
        </p>
        {link && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-app-border p-3 text-sm">
            <span className="min-w-0 break-all font-mono text-xs">{link}</span>
            <button type="button" onClick={() => copy(link)} className={`${buttonClass} ml-auto`}>Copy branch link</button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-app-border bg-app-card p-4 space-y-3">
      <h3 className="flex items-center gap-2 font-bold text-app-text"><Globe size={16} /> Web addresses</h3>

      {!info.open && (
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-app-text">
          Your plan has no online store. Website closed.
        </p>
      )}
      {info.open && !info.orders_open && (
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-app-text">Website shows, but takes no orders until paid.</p>
      )}

      {!info.platform_domain && <p className="text-sm text-app-text-muted">Shop addresses aren't switched on yet.</p>}
      {info.platform_domain && info.home && (
        <div className="text-sm">
          <span className="text-app-text-muted">Your home address is </span>
          <a href={`https://${info.home}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-amber-600 break-all">
            {info.home} <ExternalLink size={12} aria-hidden />
          </a>
          <span className="block text-xs text-app-text-muted">Used by search engines and links. Others redirect.</span>
        </div>
      )}
      {info.platform_domain && !info.home && (
        <p className="text-sm text-app-text-muted">
          Set a website name above: <span className="font-mono">name.{info.platform_domain}</span>
        </p>
      )}

      {info.address && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-app-border p-3 text-sm">
          <span className="font-semibold text-app-text break-all">{info.address}</span>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-600">Free, always working</span>
          {freeIsHome && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400">Home</span>}
          {!freeIsHome && !info.prefer_subdomain && (
            <button type="button" disabled={busy} onClick={() => setHome(null)} className={`${buttonClass} ml-auto`}><Home size={14} /> Make home</button>
          )}
        </div>
      )}

      {info.slug && (
        <p className="text-xs text-app-text-muted">
          {info.changes_left
            ? `Name changes left: ${info.changes_left === 1 ? 'once more' : 'twice'}. Old address forwards.`
            : `The name can't change again until ${info.next_change_at ? day(info.next_change_at) : 'next year'}.`}
        </p>
      )}
      {info.old_names.length > 0 && (
        <p className="text-xs text-app-text-muted">Still forwarding: {info.old_names.map((o) => `${o.slug} (until ${day(o.until)})`).join(', ')}</p>
      )}

      <div className="border-t border-app-border pt-3 space-y-2">
        <h4 className="text-sm font-semibold text-app-text">Your own domains</h4>
        {!info.own_domain_allowed ? (
          <p className="text-sm text-app-text-muted">Comes with Pro Plus, or Pro add-on.</p>
        ) : (
          <>
            {domains.length > 0 && (
              <ul className="space-y-2">
                {domains.map((d) => (
                  <AddressRow
                    key={d.hostname}
                    d={d}
                    target={info.domain_target}
                    busy={busy}
                    onCopy={copy}
                    onCheck={() => domainCall('check', d.hostname, 'Checked')}
                    onPrimary={() => setHome(d.hostname)}
                    onRemove={() => domainCall('remove', d.hostname, `${d.hostname} removed`)}
                  />
                ))}
              </ul>
            )}
            {domains.length < max ? (
              <form
                className="space-y-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!typed) return;
                  await domainCall('add', typed, 'Added. Now add the DNS records shown.');
                  setHostname('');
                }}
              >
                <div className="flex flex-wrap gap-2">
                  <TextInput
                    value={hostname}
                    onChange={(e) => setHostname(e.target.value)}
                    placeholder="www.yourshop.co.ke"
                    aria-label="Your own domain"
                    className="min-w-0 flex-1"
                  />
                  <button type="submit" disabled={busy || !typed} className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-600 disabled:opacity-60">
                    <Check size={14} /> {domains.length ? 'Add another' : 'Connect domain'}
                  </button>
                </div>
                {typed && isApexHost(typed) && (
                  <p className="flex flex-wrap items-center gap-2 text-xs text-app-text-muted">
                    <span>Easiest: connect www, it works with every domain company.</span>
                    <button type="button" onClick={() => setHostname(`www.${registeredDomain(typed)}`)} className={buttonClass}>
                      Use www.{registeredDomain(typed)}
                    </button>
                  </p>
                )}
                {suggestion && typed && !isApexHost(typed) && (
                  <p className="text-xs text-app-text-muted">Also add {suggestion}, so both reach your shop.</p>
                )}
              </form>
            ) : (
              <p className="text-xs text-app-text-muted">You have {max} own addresses, the maximum.</p>
            )}
            {info.domain_target && domains.length === 0 && (
              <p className="text-xs text-app-text-muted">
                Type your address and press Connect. You then add one CNAME record pointing to{' '}
                <span className="font-mono">{info.domain_target}</span> at your domain company, and press Check now.
              </p>
            )}
          </>
        )}
        {error && <p className="text-sm font-semibold text-red-500">{error}</p>}
      </div>
    </section>
  );
}
