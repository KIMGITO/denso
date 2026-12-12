// src/features/settings/connections/CanvaSetup.tsx
// Settings → Canva: connect or disconnect this business's Canva account (moved from Marketing →
// Studio, 2026-12-12). Designing and importing stay in Studio.
import { useState } from 'react';
import { Link2, Link2Off, RefreshCw, Wand2 } from 'lucide-react';
import { useBusinessStore } from '../../../stores/businessStore';
import { useNotificationStore } from '../../../stores/notificationStore';
import { toUserMessage } from '../../../utils/userError';
import { canvaConnect, canvaDisconnect, canvaStatus, type CanvaStatus } from '../../../services/marketing';
import { cardClass, primaryClass, secondaryClass, useLoad } from '../../marketing/shared';
import { Loader } from '@/src/components/shared/Loader';

export default function CanvaSetup() {
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const showToast = useNotificationStore((s) => s.showToast);
  const status = useLoad(() => canvaStatus(businessId).catch((): CanvaStatus => ({ configured: false, connected: false })), [businessId]);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) {
      showToast('Canva', toUserMessage(e, 'Canva did not answer.'), undefined, 'error');
    } finally { setBusy(null); }
  };

  if (!businessId) return null;
  if (!status.data) return <Loader size="section" />;
  const s = status.data;

  return (
    <section className={`${cardClass} space-y-3`} aria-label="Canva">
      <h3 className="flex items-center gap-2 font-semibold text-app-text"><Wand2 size={16} /> Canva</h3>
      {!s.configured && (
        <p className="text-sm text-app-text-muted">Canva can't be connected on this system yet. You can still design in Canva and upload the file in Marketing → Studio.</p>
      )}
      {s.configured && s.connected && (
        <>
          <p className="text-sm text-app-text-muted">Connected{s.name ? ` as ${s.name}` : ''}. Create and import designs in Marketing → Studio.</p>
          <button type="button" className={secondaryClass} disabled={busy !== null} onClick={() => run('disconnect', async () => { await canvaDisconnect(businessId); status.reload(); })}><Link2Off size={15} /> Disconnect</button>
        </>
      )}
      {s.configured && !s.connected && (
        <>
          <p className="text-sm text-app-text-muted">Connect to create designs at an advert's exact size and import them into your library.</p>
          <span className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <button type="button" className={primaryClass} disabled={busy !== null} onClick={() => run('connect', async () => {
              const { url } = await canvaConnect(businessId);
              window.open(url, '_blank', 'noopener');
              showToast('Canva', 'Allow access in the Canva tab, then come back and press "I have connected".', undefined, 'info' as any);
            })}><Link2 size={15} /> Connect Canva</button>
            <button type="button" className={secondaryClass} onClick={status.reload}><RefreshCw size={15} /> I have connected</button>
          </span>
        </>
      )}
    </section>
  );
}
