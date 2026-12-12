// src/components/website/BusinessEmailAddressCard.tsx
// Business email add-on (20261231030): the business picks one handle on the platform domain, e.g.
// kaykays@denso.co.ke, and mail to it (and to orders.kaykays@ and so on) lands in its Email Inbox.
// The database decides who may (email.manage_address), whether the plan has the add-on and whether
// the name is free; this card only shows the answers.

import { useCallback, useEffect, useState } from 'react';
import { AtSign, Check, Copy } from 'lucide-react';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { describeHandleError, handleAddress } from '../../utils/businessEmail';
import { Field, TextInput } from '../shared/Input';

interface EmailInfo {
  has_module: boolean;
  handle?: string;
  domain?: string;
  address?: string;
  previous_handle?: string;
  previous_until?: string;
}

const MAILBOXES = ['orders', 'payments', 'billing', 'info'];
const CHECK_DELAY_MS = 400;

export default function BusinessEmailAddressCard({ businessId, canManage }: { businessId: string; canManage: boolean }) {
  const [info, setInfo] = useState<EmailInfo | null>(null);
  const [typed, setTyped] = useState('');
  const [free, setFree] = useState<boolean | null>(null);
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

  // Is the name free? Asked a moment after typing stops.
  useEffect(() => {
    const name = typed.trim();
    if (!name || name.toLowerCase() === info?.handle) {
      setFree(null);
      return undefined;
    }
    const timer = setTimeout(async () => {
      const { data } = await getSupabase().rpc('business_email_handle_available', { p_handle: name });
      setFree(data === true);
    }, CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed, info?.handle]);

  const save = async () => {
    setBusy(true);
    setError('');
    const { error: err } = await getSupabase().rpc('business_email_set_handle', { p_business_id: businessId, p_handle: typed });
    setBusy(false);
    if (err) {
      setError(describeHandleError(toUserMessage(err, '')));
      return;
    }
    toast('Business email', 'Your address is saved.', undefined, 'success');
    setTyped('');
    load();
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      toast('Copied', '', undefined, 'success');
    } catch {
      // Copying isn't allowed here; the address is on screen to select.
    }
  };

  if (!info) return null;
  const address = info.address ?? handleAddress(info.handle, info.domain);

  return (
    <section className="rounded-xl border border-app-border bg-app-card p-4 space-y-3">
      <h3 className="flex items-center gap-2 font-bold text-app-text"><AtSign size={16} /> Your business email address</h3>
      {!info.has_module ? (
        <p className="text-sm text-app-text-muted">A short address such as kaykays@{info.domain ?? 'denso.co.ke'} that you can print on your website and cards. Add the Business email add-on to your plan to use it.</p>
      ) : (
        <>
          <p className="text-sm text-app-text-muted">
            Put this address on your website. Mail sent to it arrives in your Email Inbox, and you answer from there.
          </p>
          {address && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-app-text break-all">{address}</span>
              <button type="button" onClick={() => copy(address)} aria-label="Copy the address" className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-app-border px-3 py-1.5 text-sm font-semibold text-app-text hover:bg-app-bg"><Copy size={14} /> Copy</button>
            </div>
          )}
          {info.handle && info.domain && (
            <div className="space-y-1.5">
              <p className="text-xs text-app-text-muted">For one kind of mail, use its own address. Each goes to the people given that mailbox. Tap one to copy it.</p>
              <div className="flex flex-wrap gap-2">
                {MAILBOXES.map((m) => `${m}.${info.handle}@${info.domain}`).map((a) => (
                  <button key={a} type="button" onClick={() => copy(a)} className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-app-border px-2.5 py-1.5 text-xs font-semibold text-app-text hover:bg-app-bg cursor-pointer">
                    <span className="[overflow-wrap:anywhere] text-left">{a}</span><Copy size={12} className="shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
          {info.previous_handle && info.previous_until && (
            <p className="text-xs text-app-text-muted">
              {info.previous_handle}@{info.domain} still reaches you until {new Date(info.previous_until).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}.
            </p>
          )}
          {canManage ? (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
              <Field label={info.handle ? 'Change your name' : 'Choose your name'} hint="3 to 30 letters, digits or hyphens." error={free === false ? 'That name is taken or reserved.' : undefined} className="min-w-[12rem] flex-1">
                <TextInput value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="kaykays" autoCapitalize="none" autoCorrect="off" />
              </Field>
              <button type="submit" disabled={busy || !typed.trim() || free === false} className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-600 disabled:opacity-60">
                <Check size={14} /> {info.handle ? 'Change' : 'Save'}
              </button>
            </form>
          ) : (
            <p className="text-xs text-app-text-muted">Ask the owner to change this.</p>
          )}
          {free === true && <p className="text-xs text-emerald-600">{handleAddress(typed, info.domain) ?? 'That name'} is free.</p>}
        </>
      )}
      {error && <p className="text-sm font-semibold text-red-500">{error}</p>}
    </section>
  );
}
