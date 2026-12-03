// One email conversation: every message, oldest first, then the reply box. Opening it marks it
// read. A received email shows as plain text first (fits a phone, loads nothing); "Show formatted"
// draws the sender's HTML in a sealed frame: no scripts, no forms, and no pictures from the
// internet unless asked (they can tell the sender the email was opened).
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Ban, CheckCircle2, Download, Inbox, MailOpen, Paperclip, Send } from 'lucide-react';
import { useNotificationStore } from '../../stores/notificationStore';
import { useEmailInboxStore } from '../../stores/emailInboxStore';
import { toUserMessage } from '../../utils/userError';
import { ErrorBox, inputClass, primaryClass, secondaryClass } from '../marketing/shared';
import {
  fileLink, markUnread, openThread, sendReply, setThreadStatus,
  type MessageFile, type Thread, type ThreadMessage, type ThreadStatus,
} from '../../services/emailInbox';
import { STATUS_INFO, when } from './labels';

const REPLY_MAX = 10000;
const REPLY_ROWS = 5;
const KB = 1024;
/** The tallest a formatted email grows before it scrolls inside its frame. */
const FRAME_MAX_PX = 1600;
const FRAME_MIN_PX = 120;
/** The frame's body padding, top and bottom. */
const FRAME_PADDING_PX = 16;

/** The sender's HTML, sealed: nothing loads from the internet unless pictures are allowed. */
function sealed(html: string, pictures: boolean): string {
  const images = pictures ? 'data: cid: https: http:' : 'data: cid:';
  return `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${images}; font-src data:">`
    + '<base target="_blank"><style>body{margin:0;padding:8px;font-family:system-ui,sans-serif;word-break:break-word}img{max-width:100%;height:auto}</style>'
    + html;
}

function FormattedBody({ html }: { html: string }) {
  const [pictures, setPictures] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(FRAME_MIN_PX);
  const fit = () => {
    const doc = frame.current?.contentDocument;
    if (doc?.body) setHeight(Math.min(FRAME_MAX_PX, Math.max(FRAME_MIN_PX, doc.body.scrollHeight + FRAME_PADDING_PX)));
  };
  return (
    <div className="space-y-2">
      <iframe
        ref={frame}
        title="Email"
        // Same origin only so the frame's height can be read; without allow-scripts nothing in it runs.
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={sealed(html, pictures)}
        onLoad={fit}
        style={{ height }}
        className="w-full rounded-lg border border-app-border bg-white"
      />
      {!pictures && (
        <button type="button" className="text-xs font-medium text-brand-500 hover:underline cursor-pointer" onClick={() => setPictures(true)}>
          Show pictures (the sender may see that you opened it)
        </button>
      )}
    </div>
  );
}

function FileChip({ file }: { file: MessageFile }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const open = async () => {
    try {
      window.open(await fileLink(file.path), '_blank', 'noopener');
    } catch (e) {
      showToast('Email', toUserMessage(e, 'The file could not be opened.'), undefined, 'error');
    }
  };
  const size = file.bytes ? ` (${Math.max(1, Math.round(file.bytes / KB)).toLocaleString()} KB)` : '';
  if (!file.stored) {
    return (
      <span
        className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-app-bg px-2.5 py-1.5 text-xs text-app-text-muted"
        title={file.reason ?? undefined}
      >
        <Paperclip size={12} className="shrink-0" />
        <span className="truncate">
          {file.filename}
          {size}
        </span>
        <span className="shrink-0"> not kept</span>
      </span>
    );
  }
  return (
    <button type="button" onClick={open} className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-app-bg px-2.5 py-1.5 text-xs text-app-text ring-1 ring-app-border hover:ring-brand-500 cursor-pointer">
      <Download size={12} className="shrink-0" /><span className="truncate">{file.filename}{size}</span>
    </button>
  );
}

function MessageCard({ m }: { m: ThreadMessage }) {
  const [formatted, setFormatted] = useState(!m.text && !!m.html);
  const out = m.direction === 'out';
  const status = out && m.status ? STATUS_INFO[m.status] : null;
  return (
    <li className={`min-w-0 rounded-xl border p-3 sm:p-4 ${out ? 'border-brand-500/30 bg-brand-500/5' : 'border-app-border bg-app-card'}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-app-text">
            {out ? `${m.sentBy ?? 'Staff'} replied` : (m.fromName || m.fromEmail)}
          </p>
          <p className="truncate text-xs text-app-text-muted">{out ? `To ${m.toEmail}` : m.fromEmail}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {m.autoReply && <span className="rounded-full bg-app-bg px-2 py-0.5 text-[11px] text-app-text-muted">Automatic</span>}
          {status && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.tone}`} title={status.help}>{status.label}</span>}
          <span className="text-xs text-app-text-muted">{when(m.at)}</span>
        </div>
      </div>
      <div className="mt-3 min-w-0">
        {formatted && m.html
          ? <FormattedBody html={m.html} />
          : <p className="whitespace-pre-wrap text-sm text-app-text [overflow-wrap:anywhere]">{m.text || '(No text)'}</p>}
        {m.html && m.text && (
          <button type="button" className="mt-2 text-xs font-medium text-brand-500 hover:underline cursor-pointer" onClick={() => setFormatted((f) => !f)}>
            {formatted ? 'Show plain text' : 'Show formatted'}
          </button>
        )}
      </div>
      {m.error && out && <p className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">{m.error}</p>}
      {m.files.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">{m.files.map((f) => <FileChip key={f.id} file={f} />)}</div>
      )}
    </li>
  );
}

function ReplyBox({ thread, onSent }: { thread: Thread; onSent: () => void }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try {
      const r = await sendReply(thread.id, body);
      if (r.status === 'skipped') {
        showToast('Email', r.message || 'This address does not take emails.', undefined, 'error');
      } else {
        showToast('Email', `Reply sent to ${thread.contactEmail}.`, undefined, 'success');
      }
      setBody('');
      onSent();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'The reply could not be sent. Try again.'), undefined, 'error');
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="space-y-2 rounded-xl border border-app-border bg-app-card p-3 sm:p-4">
      <label htmlFor="inbox-reply" className="block text-sm font-medium text-app-text">Reply to {thread.contactName || thread.contactEmail}</label>
      <textarea
        id="inbox-reply"
        rows={REPLY_ROWS}
        maxLength={REPLY_MAX}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Write your reply"
        className={inputClass}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-app-text-muted">Goes from the {thread.mailbox} address; their answer comes back here.</p>
        <button type="button" className={primaryClass} disabled={sending || !body.trim()} onClick={send}>
          <Send size={14} /> {sending ? 'Sending...' : 'Send reply'}
        </button>
      </div>
    </div>
  );
}

export default function ThreadView({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const refreshBadge = useEmailInboxStore((s) => s.refresh);
  const [thread, setThread] = useState<Thread | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const t = await openThread(id);
        if (!live) return;
        setThread(t);
        setError(null);
        refreshBadge();
        onChanged();
      } catch (e) {
        if (live) setError(toUserMessage(e, 'Could not open the conversation.'));
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, n]);

  const act = async (run: () => Promise<void>, done: string, leave = false) => {
    setBusy(true);
    try {
      await run();
      showToast('Email', done, undefined, 'success');
      refreshBadge();
      onChanged();
      if (leave) onBack(); else setN((x) => x + 1);
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not change it.'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };
  const status = (s: ThreadStatus, done: string) => act(() => setThreadStatus(id, s), done, s !== 'open');

  if (error) return <ErrorBox message={error} onRetry={() => setN((x) => x + 1)} />;
  if (!thread) return <p className="text-sm text-app-text-muted">Opening...</p>;

  const who = thread.contactName || thread.contactEmail;
  return (
    <div className="min-w-0 space-y-4">
      <div className="space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-app-text-muted hover:text-app-text cursor-pointer lg:hidden"
        >
          <ArrowLeft size={16} /> All conversations
        </button>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-app-text [overflow-wrap:anywhere]">
            {thread.subject || '(No subject)'}
          </h2>
          <p className="mt-0.5 text-sm text-app-text-muted [overflow-wrap:anywhere]">
            {who !== thread.contactEmail
              ? `${who}   ${thread.contactEmail}`
              : who}
            {thread.customerId && '   Customer'}
            {!thread.customerId && thread.supplierId && '   Supplier'}
            {`   ${thread.mailbox}`}
          </p>
        </div>
        {thread.canReply && (
          <div className="flex flex-wrap gap-2">
            {thread.status === 'open' && (
              <button
                type="button"
                className={secondaryClass}
                disabled={busy}
                onClick={() => status('closed', 'Marked as done.')}
              >
                <CheckCircle2 size={14} /> Done
              </button>
            )}
            {thread.status !== 'open' && (
              <button
                type="button"
                className={secondaryClass}
                disabled={busy}
                onClick={() => status('open', 'Moved back to the inbox.')}
              >
                <Inbox size={14} /> Back to inbox
              </button>
            )}
            <button
              type="button"
              className={secondaryClass}
              disabled={busy}
              onClick={() =>
                act(() => markUnread(id), 'Marked as unread.', true)
              }
            >
              <MailOpen size={14} /> Unread
            </button>
            {thread.status !== 'spam' && (
              <button
                type="button"
                className={secondaryClass}
                disabled={busy}
                onClick={() =>
                  status(
                    'spam',
                    `Marked as spam. Mail from ${thread.contactEmail} is no longer kept.`,
                  )
                }
              >
                <Ban size={14} /> Spam
              </button>
            )}
          </div>
        )}
      </div>
      <ol className="space-y-3">
        {thread.messages.map((m) => (
          <MessageCard key={m.id} m={m} />
        ))}
      </ol>
      {thread.canReply && thread.status !== 'spam' && (
        <ReplyBox
          thread={thread}
          onSent={() => {
            setN((x) => x + 1);
            onChanged();
            refreshBadge();
          }}
        />
      )}
      {!thread.canReply && (
        <p className="text-xs text-app-text-muted">
          You can read this mailbox but not answer from it.
        </p>
      )}
    </div>
  );
}
