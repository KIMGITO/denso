// src/components/website/EmailDomainCard.tsx
// Branded email (20261226001): the business's own domain for the emails it sends (receipts,
// invoices, orders). Registered with Resend through the website-domain edge function; the
// business adds Resend's DNS records (SPF, DKIM, return path). Mail comes from it only once Resend
// says it is verified; until then, and if it ever stops working, from the platform's address
// with the business's name and its reply-to. This card says which, so nothing changes silently.

import { useCallback, useEffect, useState } from 'react';
import { Check, Mail, RefreshCw, Trash2 } from 'lucide-react';
import { getSupabase } from '../../services/supabaseClient';
import { SupabaseService } from '../../services/supabaseService';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { registeredDomain } from '../../utils/domains';
import { TextInput } from '../shared/Input';
import { DnsTable, type WebAddressInfo } from './WebAddressCard';

const STATUS: Record<string, [string, string]> = {
  verified: ['Verified', 'bg-emerald-500/15 text-emerald-600'],
  pending: ['Checking your DNS', 'bg-amber-500/15 text-amber-600'],
  not_started: ['Waiting for your DNS', 'bg-amber-500/15 text-amber-600'],
  partially_verified: ['Partly found', 'bg-amber-500/15 text-amber-600'],
  temporary_failure: ['Not found for now', 'bg-red-500/15 text-red-500'],
  failed: ['Not working', 'bg-red-500/15 text-red-500'],
};
const statusOf = (status: string) => STATUS[status] ?? [status, 'bg-app-bg text-app-text-muted'];

const buttonClass = 'inline-flex min-h-9 items-center gap-1 rounded-lg border border-app-border px-3 py-1.5 text-sm font-semibold text-app-text hover:bg-app-bg disabled:opacity-60';

export default function EmailDomainCard({ businessId }: { businessId: string }) {
  const [info, setInfo] = useState<WebAddressInfo | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const toast = useNotificationStore((s) => s.showToast);

  const load = useCallback(async () => {
    const { data, error: err } = await getSupabase().rpc('website_address_info', { p_business_id: businessId });
    setInfo(err ? null : (data as WebAddressInfo));
  }, [businessId]);
  useEffect(() => {
    load();
  }, [load]);

  const call = async (action: 'email_add' | 'email_check' | 'email_remove', ok: string, domain?: string) => {
    setBusy(true);
    setError('');
    try {
      await SupabaseService.callEdgeFunction('website-domain', { action, businessId, domain });
      toast('Email domain', ok, undefined, 'success');
      setTyped('');
      setConfirming(false);
    } catch (err) {
      setError(toUserMessage(err, 'That did not work. Please try again.'));
    } finally {
      setBusy(false);
      load();
    }
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      toast('Copied', '', undefined, 'success');
    } catch {
      // Copying isn't allowed here; the text is on screen to select.
    }
  };

  if (!info) return null;
  const mail = info.email_domain ?? null;
  const verified = mail?.status === 'verified';
  // The usual choice: the domain of the shop's own web address.
  const own = (info.domains ?? []).find((d) => d.is_primary) ?? info.domains?.[0];
  const suggestion = own ? registeredDomain(own.hostname) : '';

  return (
    <section className="rounded-xl border border-app-border bg-app-card p-4 space-y-3">
      <h3 className="flex items-center gap-2 font-bold text-app-text"><Mail size={16} /> Email from your own domain</h3>
      <p className="text-sm text-app-text-muted">
        {verified
          ? `Receipts, invoices and order emails come from your domain, for example orders@${mail?.domain}.`
          : 'Until your domain is verified, emails come from the platform\'s address with your shop\'s name, and replies come to you.'}
      </p>

      {!info.own_domain_allowed && <p className="text-sm text-app-text-muted">Comes with your own web address (Pro Plus, or an add-on to Pro).</p>}

      {info.own_domain_allowed && mail && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-app-text break-all">{mail.domain}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusOf(mail.status)[1]}`}>{statusOf(mail.status)[0]}</span>
            {mail.checked_at && <span className="text-xs text-app-text-muted">Checked {new Date(mail.checked_at).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>}
          </div>
          {!verified && mail.records.length > 0 && (
            <>
              <p className="text-xs text-app-text-muted">
                Add these at the company you bought the domain from. They let mail servers trust email from your domain (SPF and DKIM). They don't change your website or your own mailboxes. If your domain has no DMARC record yet, also add TXT <span className="font-mono">_dmarc</span> with <span className="font-mono">v=DMARC1; p=none;</span>
              </p>
              <DnsTable records={mail.records} onCopy={copy} />
            </>
          )}
          {mail.last_error && <p className="text-xs text-red-500">{mail.last_error}</p>}
          <div className="flex flex-wrap gap-2">
            {!verified && <button type="button" disabled={busy} onClick={() => call('email_check', 'Checked')} className={buttonClass}><RefreshCw size={14} /> Check now</button>}
            {confirming ? (
              <>
                <button type="button" disabled={busy} onClick={() => call('email_remove', 'Emails come from the platform\'s address again')} className={`${buttonClass} text-red-500`}><Trash2 size={14} /> Yes, stop using it</button>
                <button type="button" onClick={() => setConfirming(false)} className={buttonClass}>Keep it</button>
              </>
            ) : (
              <button type="button" disabled={busy} onClick={() => setConfirming(true)} className={`${buttonClass} text-red-500`}><Trash2 size={14} /> Remove</button>
            )}
          </div>
        </div>
      )}

      {info.own_domain_allowed && !mail && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const domain = typed.trim() || suggestion;
            if (domain) await call('email_add', 'Added. Now add the DNS records shown.', domain);
          }}
        >
          <TextInput value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={suggestion || 'yourshop.co.ke'} aria-label="Domain to send email from" className="min-w-0 flex-1" />
          <button type="submit" disabled={busy || !(typed.trim() || suggestion)} className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-600 disabled:opacity-60">
            <Check size={14} /> Use for email
          </button>
        </form>
      )}
      {error && <p className="text-sm font-semibold text-red-500">{error}</p>}
    </section>
  );
}
