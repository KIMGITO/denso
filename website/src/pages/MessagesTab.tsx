import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { fetchMessages, friendlyError, markMessagesRead, Message, sendMessage } from '../api';
import { useStorefront } from '../store';
import { ErrorText, formatDateTime, Loading, primaryButton } from '../ui';

export default function MessagesTab({ onRead }: { onRead: () => void }) {
  const { business } = useStorefront();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const data = await fetchMessages();
    setMessages(data);
    if (data.some((m) => m.sender !== 'customer' && !m.read_at)) {
      await markMessagesRead();
      onRead();
    }
  }, [onRead]);

  useEffect(() => {
    load().catch((err) => setError(friendlyError(err)));
    const timer = setInterval(() => load().catch(() => undefined), 15000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages?.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    if (!body.trim()) { setBusy(false); return; }
    try {
      await sendMessage(body.trim());
      setBody('');
      await load();
    } catch (err) {
      setError(friendlyError(err, "We couldn't send your message. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  if (!messages) return error ? <ErrorText>{error}</ErrorText> : <Loading />;

  const who = (m: Message) => (m.sender === 'customer' ? 'You' : m.sender === 'system' ? business.name : m.staff_name || business.name);
  // Messages from the same person within 5 minutes sit together: one name, one time.
  const GROUP_MS = 5 * 60 * 1000;
  const sameGroup = (a?: Message, b?: Message) =>
    !!a && !!b && who(a) === who(b) && dayKey(a.created_at) === dayKey(b.created_at)
    && Math.abs(new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) < GROUP_MS;

  return (
    <div className="max-w-2xl">
      <div aria-live="polite" className="chat-scroll max-h-[60dvh] overflow-y-auto rounded-2xl border border-line px-3 py-4 sm:px-5">
        {messages.length === 0 && (
          <p className="py-10 text-center text-muted">Send a message. Our team replies here.</p>
        )}
        {messages.map((message, i) => {
          const mine = message.sender === 'customer';
          const prev = messages[i - 1];
          const next = messages[i + 1];
          const newDay = !prev || dayKey(prev.created_at) !== dayKey(message.created_at);
          const first = !sameGroup(prev, message);
          const last = !sameGroup(message, next);
          return (
            <div key={message.id}>
              {newDay && (
                <p className="my-4 text-center first:mt-0">
                  <span className="rounded-full bg-sand px-3 py-1 text-xs font-medium text-muted">{dayLabel(message.created_at)}</span>
                </p>
              )}
              <div className={`flex flex-col ${mine ? 'items-end' : 'items-start'} ${first ? 'mt-4' : 'mt-1'} ${newDay ? '!mt-0' : ''}`}>
                {first && !mine && <p className="mb-1 px-1 text-xs font-medium text-muted">{who(message)}</p>}
                <div
                  className={`chat-bubble max-w-[80%] px-4 py-2.5 leading-relaxed shadow-sm ${mine ? 'chat-bubble-mine' : 'chat-bubble-theirs'} ${last ? (mine ? 'rounded-br-md' : 'rounded-bl-md') : ''}`}
                >
                  <p className="whitespace-pre-wrap break-words">{message.body}</p>
                  {message.order_id && <a href={`/account/orders/${message.order_id}`} className="mt-1 inline-block text-sm font-medium underline">Order status</a>}
                </div>
                {last && (
                  <time dateTime={message.created_at} title={formatDateTime(message.created_at)} className="mt-1 px-1 text-xs tabular-nums text-muted">
                    {timeOf(message.created_at)}
                  </time>
                )}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <form onSubmit={handleSubmit} className="mt-3 flex items-end gap-2 rounded-3xl border border-line bg-white p-1.5 pl-4 focus-within:border-brand">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Your message</span>
          <textarea
            required
            rows={1}
            maxLength={1000}
            value={body}
            onChange={(e) => { setBody(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`; }}
            onKeyDown={(e) => {
              // Enter sends, Shift+Enter starts a new line (phones keep Enter as a new line).
              if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) {
                e.preventDefault();
                if (body.trim() && !busy) e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Write a message"
            className="block max-h-40 w-full resize-none bg-transparent py-2.5 text-base outline-none"
          />
        </label>
        <button type="submit" disabled={busy || !body.trim()} aria-label="Send message" className={`${primaryButton} !size-11 !min-h-0 !min-w-0 shrink-0 aspect-square !rounded-full !p-0`}>
          <Send size={18} aria-hidden />
        </button>
      </form>
      <div className="mt-2"><ErrorText>{error}</ErrorText></div>
    </div>
  );
}

const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Nairobi' });
function dayLabel(iso: string): string {
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86400000).toISOString());
  const key = dayKey(iso);
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  return new Date(iso).toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' });
}
