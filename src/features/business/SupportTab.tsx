// src/features/business/SupportTab.tsx
// Business > Support: messages with us, and letting our team into this branch for a while.
import { useCallback, useEffect, useState } from 'react';
import SupportAccessCard from '../../components/support/SupportAccessCard';
import { TextInput } from '../../components/shared/Input';
import { getSupabase } from '../../services/supabaseClient';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { btnSave, card, when } from '../console/common';

interface Message { id: string; from_platform: boolean; sender_name: string | null; body: string; created_at: string }
const LATEST = 50;

export default function SupportTab({ businessId }: { businessId: string }) {
  const toast = useNotificationStore((s) => s.showToast);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await getSupabase().from('support_messages').select('*').eq('business_id', businessId)
      .order('created_at', { ascending: false }).limit(LATEST);
    setMessages((data as Message[]) ?? []);
  }, [businessId]);
  useEffect(() => {
    void load();
  }, [load]);

  const send = async () => {
    setBusy(true);
    const { error } = await getSupabase().rpc('send_support_message', { p_business_id: businessId, p_body: text });
    setBusy(false);
    if (error) {
      toast('Support', toUserMessage(error, 'Could not send it.'), undefined, 'error');
      return;
    }
    setText('');
    void load();
  };

  return (
    <div className="space-y-4">
      <section className={`${card} space-y-3`}>
        <h3 className="text-sm font-semibold">Messages</h3>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) void send(); }}>
          <TextInput value={text} onChange={(e) => setText(e.target.value)} placeholder="Write to support" className="flex-1" />
          <button type="submit" className={btnSave} disabled={!text.trim() || busy}>Send</button>
        </form>
        {messages.map((m) => (
          <div key={m.id} className={`rounded-xl p-2.5 text-sm ${m.from_platform ? 'bg-sky-500/10' : 'bg-app-bg'}`}>
            <p className="text-[11px] text-app-text-muted">{m.from_platform ? 'Support' : m.sender_name ?? 'You'}, {when(m.created_at)}</p>
            <p className="whitespace-pre-wrap">{m.body}</p>
          </div>
        ))}
      </section>
      <SupportAccessCard businessId={businessId} />
    </div>
  );
}
