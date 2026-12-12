// src/components/website/EmailReceivingCard.tsx
// Own-domain email add-on (20261231030): receive mail sent to the business's own domain
// (support@kaykays.co.ke) in the Email Inbox. Sending from the domain is EmailDomainCard's job; this
// adds the one MX record that brings mail in. "Receiving" is only shown once the website-domain
// function has looked the domain's MX up and found it pointing at us.

import { useCallback, useEffect, useState } from 'react';
import { Inbox, RefreshCw } from 'lucide-react';
import { getSupabase } from '../../services/supabaseClient';
import { SupabaseService } from '../../services/supabaseService';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { receivingWarning } from '../../utils/businessEmail';

interface EmailInfo {
  own_domain: boolean;
  own_domain_name?: string;
  receiving_status?: 'waiting' | 'receiving' | 'failing';
}
interface CheckResult {
  status: 'waiting' | 'receiving';
  mx: { host: string; priority: number };
  existing_mx: string[];
}

const CHIP: Record<string, [string, string]> = {
  receiving: ['Receiving', 'bg-emerald-500/15 text-emerald-600'],
  waiting: ['Waiting for your DNS', 'bg-amber-500/15 text-amber-600'],
  failing: ['Not working', 'bg-red-500/15 text-red-500'],
};

export default function EmailReceivingCard({ businessId, canManage }: { businessId: string; canManage: boolean }) {
  const [info, setInfo] = useState<EmailInfo | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useNotificationStore((s) => s.showToast);

  const load = useCallback(async () => {
    const { data, error: err } = await getSupabase().rpc('business_email_info', { p_business_id: businessId });
    setInfo(err ? null : (data as EmailInfo));
  }, [businessId]);
  useEffect(() => {
    load();
  }, [load]);

  const check = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await SupabaseService.callEdgeFunction('website-domain', { action: 'receiving_check', businessId }) as CheckResult;
      setResult(data);
      toast('Email on your domain', data.status === 'receiving' ? 'Mail to your domain now reaches your inbox.' : 'Not receiving yet.', undefined, data.status === 'receiving' ? 'success' : 'info');
    } catch (err) {
      setError(toUserMessage(err, 'That did not work. Please try again.'));
    } finally {
      setBusy(false);
      load();
    }
  };

  if (!info?.own_domain) return null;
  const status = info.receiving_status ?? 'waiting';
  const warning = result?.status === 'waiting' ? receivingWarning(result.existing_mx) : null;

  return (
    <section className="rounded-xl border border-app-border bg-app-card p-4 space-y-3">
      <h3 className="flex items-center gap-2 font-bold text-app-text"><Inbox size={16} /> Receive mail on your own domain</h3>
      {!info.own_domain_name ? (
        <p className="text-sm text-app-text-muted">Add your email domain above first.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-app-text break-all">{info.own_domain_name}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${(CHIP[status] ?? CHIP.waiting)[1]}`}>{(CHIP[status] ?? CHIP.waiting)[0]}</span>
          </div>
          <p className="text-sm text-app-text-muted">
            {status === 'receiving'
              ? 'Mail to these mailboxes reaches your Inbox.'
              : 'Press Check first. We show the record.'}
          </p>
          {warning && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-app-text">{warning}</p>}
          {result && result.status === 'waiting' && (
            <p className="text-xs text-app-text-muted">
              At your domain company: MX, @, <span className="font-mono break-all">{result.mx.host}</span>, priority <span className="font-mono">{result.mx.priority}</span>.
            </p>
          )}
          {canManage && status !== 'receiving' && (
            <button type="button" disabled={busy} onClick={check} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-app-border px-3 py-1.5 text-sm font-semibold text-app-text hover:bg-app-bg disabled:opacity-60"><RefreshCw size={14} /> Check</button>
          )}
        </>
      )}
      {error && <p className="text-sm font-semibold text-red-500">{error}</p>}
    </section>
  );
}
