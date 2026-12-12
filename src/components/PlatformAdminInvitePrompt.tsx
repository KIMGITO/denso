// Someone invited to be a platform admin accepts or declines it here after signing in. The database
// shows the invitation only to its own confirmed email, and nobody is an admin until they accept.
import { useEffect, useState } from 'react';
import { getSupabase } from '../services/supabaseClient';
import { forgetPlatformAdmin, setConsoleOpen } from '../utils/platformConsole';
import { toUserMessage } from '../utils/userError';

interface Invite {
  invited_by_name: string;
  expires_at: string;
}

export default function PlatformAdminInvitePrompt({ userId }: { userId: string | null | undefined }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setInvite(null);
    if (!userId) return undefined;
    let live = true;
    getSupabase()
      .rpc('platform_admin_invite_mine')
      .then(({ data, error: e }) => {
        if (live && !e) setInvite((data as Invite) ?? null);
      });
    return () => {
      live = false;
    };
  }, [userId]);

  if (!invite || !userId) return null;

  const respond = async (accept: boolean) => {
    setBusy(true);
    setError('');
    const { error: e } = await getSupabase().rpc('platform_admin_invite_respond', { p_accept: accept });
    setBusy(false);
    if (e) return setError(toUserMessage(e, 'That did not work. Please try again.'));
    setInvite(null);
    if (!accept) return;
    forgetPlatformAdmin(userId);
    setConsoleOpen(true);
    window.location.reload();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="admin-invite-title" className="w-full max-w-sm rounded-2xl bg-app-card border border-app-border p-5 space-y-3 text-app-text">
        <h2 id="admin-invite-title" className="text-base font-semibold">Be a platform admin?</h2>
        <p className="text-sm text-app-text-muted">
          {invite.invited_by_name} invited you to help run the platform: businesses, plans and payments.
          Accept only if you expected this.
        </p>
        <p className="text-xs text-app-text-muted">
          The invitation ends on {new Date(invite.expires_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}.
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" disabled={busy} onClick={() => respond(false)} className="px-3 py-2 text-sm rounded-xl border border-app-border cursor-pointer disabled:opacity-60">
            Decline
          </button>
          <button type="button" disabled={busy} onClick={() => respond(true)} className="px-3 py-2 text-sm font-semibold rounded-xl bg-amber-500 text-slate-950 cursor-pointer disabled:opacity-60">
            {busy ? 'Working...' : 'Accept'}
          </button>
        </div>
      </div>
    </div>
  );
}
