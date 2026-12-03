// Email a live campaign to the customers who agreed to offers (20261218003). The database queues
// one email per customer, sends them in the background and skips anyone who turned offers off.
import { useState } from 'react';
import { Mail } from 'lucide-react';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { campaignEmailInfo, emailCampaign, formatInZone } from '../../services/marketing';
import { cardClass, count, plural, primaryClass, secondaryClass, useLoad } from './shared';

export default function CampaignEmailCard({ campaignId, live, tz }: { campaignId: string; live: boolean; tz: string }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const info = useLoad(() => campaignEmailInfo(campaignId), [campaignId]);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const d = info.data;
  const fresh = d ? Math.max(0, d.audience - d.queued) : 0;

  const send = async () => {
    setBusy(true);
    try {
      const added = await emailCampaign(campaignId);
      showToast('Campaign email', added > 0 ? `${plural(added, 'email')} on the way. They go out over the next few minutes.` : 'Everyone who agreed to offers already has it.', undefined, 'success');
      setAsking(false);
      info.reload();
    } catch (e) {
      showToast('Campaign email', toUserMessage(e, 'Could not send the emails.'), undefined, 'error');
    } finally { setBusy(false); }
  };

  return (
    <section className={cardClass} aria-label="Email customers">
      <h3 className="flex items-center gap-2 font-semibold text-app-text"><Mail size={16} /> Email customers</h3>
      {!d ? (
        <p className="mt-1 text-sm text-app-text-muted">{info.error ?? 'Counting customers…'}</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-app-text-muted">
            {plural(d.audience, 'customer')} agreed to offers by email.
            {d.queued > 0 && ` ${count(d.sent)} of ${count(d.queued)} sent${d.emailedAt ? `, last on ${formatInZone(d.emailedAt, tz)}` : ''}.`}
          </p>
          {!live && <p className="mt-2 text-sm text-app-text-muted">Publish the campaign first.</p>}
          {live && fresh > 0 && !asking && (
            <div className="mt-3 flex justify-end">
              <button type="button" className={primaryClass} disabled={busy} onClick={() => setAsking(true)}>
                <Mail size={15} /> Email {plural(fresh, 'customer')}
              </button>
            </div>
          )}
          {asking && (
            <div role="alertdialog" className="mt-3 space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-app-text">
              <p>Send this campaign to {plural(fresh, 'customer')}? Each email has an unsubscribe link.</p>
              <span className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <button type="button" className={secondaryClass} onClick={() => setAsking(false)}>Not now</button>
                <button type="button" className={primaryClass} disabled={busy} onClick={send}>Send</button>
              </span>
            </div>
          )}
        </>
      )}
    </section>
  );
}
