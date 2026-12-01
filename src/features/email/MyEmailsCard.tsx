// Profile: which work emails this person gets. Only staff notices (approvals, digests, reports) can
// be turned off here; sign-in codes and security notices always go. The business decides which
// roles get each one (Email > Automation); this is each person's own "not for me".
import React, { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { Switch } from '../../components/shared/Switch';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { loadMyEmailOptouts, setMyEmailOptout } from '../../services/emailAdmin';

interface StaffKind {
  kind: string;
  label: string;
  description: string;
}

export default function MyEmailsCard() {
  const showToast = useNotificationStore((s) => s.showToast);
  const [kinds, setKinds] = useState<StaffKind[] | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [{ data, error }, out] = await Promise.all([
          getSupabase().from('email_kinds').select('kind, label, description').eq('purpose', 'staff').eq('mandatory', false).order('sort'),
          loadMyEmailOptouts(),
        ]);
        if (error) throw error;
        if (!live) return;
        setKinds((data ?? []) as StaffKind[]);
        setOff(new Set(out ?? []));
      } catch {
        // Before the email update is on the server there is nothing to show.
        if (live) setKinds([]);
      }
    })();
    return () => { live = false; };
  }, []);

  const toggle = async (kind: string, wanted: boolean) => {
    const next = new Set(off);
    if (wanted) next.delete(kind); else next.add(kind);
    setOff(next);
    try {
      await setMyEmailOptout(kind, !wanted);
    } catch (e) {
      setOff(off);
      showToast('Email', toUserMessage(e, 'Could not change it.'), undefined, 'error');
    }
  };

  if (!kinds || kinds.length === 0) return null;
  return (
    <div className="bg-app-card border border-app-border rounded-2xl p-4 shadow-sm space-y-3">
      <div className="flex items-center gap-3">
        <div className="p-2.5 bg-amber-500/10 text-amber-500 rounded-xl"><Mail size={18} /></div>
        <div>
          <h3 className="text-xs font-bold text-app-text">Work emails I get</h3>
          <p className="text-[10px] text-app-text-muted mt-0.5">Sign-in codes and security notices always come.</p>
        </div>
      </div>
      <div className="space-y-3">
        {kinds.map((k) => (
          <Switch key={k.kind} checked={!off.has(k.kind)} onChange={(v) => void toggle(k.kind, v)} label={k.label} description={k.description} />
        ))}
      </div>
    </div>
  );
}
