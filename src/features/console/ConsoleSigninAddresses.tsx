// Console: website addresses to add to (or remove from) Google sign-in. The database writes a task
// whenever a company's website address appears, changes or goes away
// (20261231067_signin_address_tasks.sql); the watchdog also sends the open ones to Telegram.
// Google has no way for the app to change the list, so the admin does it by hand and presses Done.

import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { Loader } from '../../components/shared/Loader';
import { Segmented } from '../../components/shared/Choice';
import { CopyRef } from '../../components/shared/CopyRef';
import { Note, btnMain, card, when } from './common';

interface SigninTask {
  id: string;
  company_name: string;
  host: string;
  action: 'add' | 'remove';
  reason: string;
  created_at: string;
  done_at: string | null;
}

type Filter = 'open' | 'done';

export default function ConsoleSigninAddresses() {
  const [filter, setFilter] = useState<Filter>('open');
  const [rows, setRows] = useState<SigninTask[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    let q = getSupabase().from('platform_signin_addresses')
      .select('id, company_name, host, action, reason, created_at, done_at');
    q = filter === 'open' ? q.is('done_at', null).order('created_at') : q.not('done_at', 'is', null).order('done_at', { ascending: false }).limit(100);
    const { data, error: err } = await q;
    if (err) setError(toUserMessage(err, "Couldn't load the addresses."));
    else { setRows((data ?? []) as SigninTask[]); setError(null); }
  }, [filter]);
  useEffect(() => { void load(); }, [load]);

  const done = async (t: SigninTask) => {
    setBusy(t.id);
    const { error: err } = await getSupabase().rpc('platform_signin_address_done', { p_id: t.id });
    setBusy(null);
    if (err) useNotificationStore.getState().showToast('Not saved', toUserMessage(err, "Couldn't mark it done."), undefined, 'error');
    void load();
  };

  return (
    <div className="space-y-3">
      <Note tone="info">
        For each address: in Google Cloud &gt; Credentials &gt; the Web client, add or remove it under
        Authorised JavaScript origins (as https://address). In Supabase &gt; Authentication &gt; URL
        Configuration, add or remove https://address/** under Redirect URLs. Then press Done. Shops are told
        Google sign-in works within 12 hours.
      </Note>
      <Segmented<Filter> options={[{ id: 'open', label: 'To do' }, { id: 'done', label: 'Done' }]} value={filter} onChange={setFilter} size="sm" ariaLabel="Which addresses" />
      {error && <Note tone="danger">{error}</Note>}
      {!rows && !error && <Loader />}
      {rows && rows.length === 0 && <p className={`${card} text-sm text-app-text-muted`}>{filter === 'open' ? 'Nothing to do.' : 'None yet.'}</p>}
      {rows?.map((t) => (
        <div key={t.id} className={`${card} flex flex-wrap items-center gap-3 border-l-4 ${t.action === 'add' ? 'border-l-emerald-500' : 'border-l-red-500'}`}>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              {t.action === 'add' ? 'Add' : 'Remove'} <CopyRef value={`https://${t.host}`} label="address" />
            </p>
            <p className="text-xs text-app-text-muted">{t.company_name}: {t.reason}. {when(t.created_at)}{t.done_at ? `, done ${when(t.done_at)}` : ''}</p>
          </div>
          {!t.done_at && (
            <button type="button" className={btnMain} disabled={busy === t.id} onClick={() => void done(t)}>
              {busy === t.id ? 'Saving…' : 'Done'}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
