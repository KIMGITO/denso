// One email that was sent, or is set to go: each person and what happened to theirs, and who was left
// out. A scheduled one can be cancelled (it becomes a draft again); one going out over several days
// can be stopped for whoever hasn't got it yet.
import { ArrowLeft, Ban, Copy } from 'lucide-react';
import { appDialog } from '../../../components/AppDialog';
import { Loader } from '../../../components/shared/Loader';
import { useNotificationStore } from '../../../stores/notificationStore';
import { toUserMessage } from '../../../utils/userError';
import { ErrorBox, useLoad } from '../../marketing/shared';
import { iconButtonClass } from '../../website/ui';
import { cancelBroadcast, forPeople, loadBroadcast, type BroadcastFields } from '../../../services/emailBroadcasts';
import { STATUS_INFO, when } from '../labels';

export default function SentDetail({ id, onClose, onAgain, onChanged }: {
  id: string;
  onClose: () => void;
  onAgain: (f: BroadcastFields) => void;
  onChanged: () => void;
}) {
  const showToast = useNotificationStore((s) => s.showToast);
  const { data: b, error, reload } = useLoad(() => loadBroadcast(id), [id]);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!b) return <Loader label="Opening the email…" />;

  const waiting = b.recipients.filter((r) => r.status === 'queued').length;
  const scheduled = b.status === 'scheduled';
  const stop = async () => {
    const ok = await appDialog.confirm({
      title: scheduled ? 'Cancel this email?' : `Stop it for ${forPeople(waiting)}?`,
      message: scheduled ? 'It goes back to your drafts.' : "Those who already got it keep it.",
      confirmLabel: scheduled ? 'Cancel email' : 'Stop', cancelLabel: 'Go back', destructive: true,
    });
    if (!ok) return;
    try {
      await cancelBroadcast(id);
      showToast('Email', scheduled ? 'Cancelled. It is in your drafts.' : 'Stopped.', undefined, 'success');
      onChanged();
      if (scheduled) onClose(); else reload();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'It could not be stopped.'), undefined, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onClose} className={iconButtonClass} aria-label="Back" title="Back"><ArrowLeft size={16} /> <span className="max-sm:hidden">Back</span></button>
        <div className="ml-auto flex items-center gap-2 whitespace-nowrap">
          {(scheduled || waiting > 0) && <button type="button" className={iconButtonClass} onClick={stop}><Ban size={15} /> {scheduled ? 'Cancel email' : 'Stop the rest'}</button>}
          <button type="button" className={iconButtonClass} onClick={() => onAgain({ subject: b.subject, blocks: b.blocks, audience: b.audience })}><Copy size={15} /> Use again</button>
        </div>
      </div>
      <div>
        <h2 className="font-display text-lg font-bold text-app-text [overflow-wrap:anywhere]">{b.subject}</h2>
        <p className="text-sm text-app-text-muted">
          {scheduled ? `Goes ${when(b.sendAt)}` : b.status === 'cancelled' ? 'Not sent: the company was suspended or the branch closed when it was due.' : `Sent ${when(b.sentAt)}`}
          {b.createdBy ? ` by ${b.createdBy}` : ''}.
        </p>
      </div>
      {scheduled && <p className="rounded-xl border border-dashed border-app-border p-6 text-center text-sm text-app-text-muted">The people are worked out when it goes.</p>}
      {b.recipients.length > 0 && (
        <ul className="divide-y divide-app-border overflow-hidden rounded-xl border border-app-border bg-app-card">
          {b.recipients.map((r) => (
            <li key={`${r.email} ${r.name}`} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-app-text">{r.name}</p>
                <p className="truncate text-xs text-app-text-muted">{r.email}{r.status === 'queued' && new Date(r.sendAfter).getTime() > Date.now() ? `, goes ${when(r.sendAfter)}` : ''}</p>
                {r.error && <p className="text-xs text-red-700 dark:text-red-300">{r.error}</p>}
              </div>
              <span title={STATUS_INFO[r.status].help} className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_INFO[r.status].tone}`}>{STATUS_INFO[r.status].label}</span>
            </li>
          ))}
        </ul>
      )}
      {b.leftOut.length > 0 && (
        <div className="rounded-xl border border-app-border p-4">
          <p className="text-sm font-medium text-app-text">Left out</p>
          <ul className="mt-1 space-y-1 text-sm text-app-text-muted">{b.leftOut.map((x) => <li key={x.name + x.reason}>{x.name}: {x.reason}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
