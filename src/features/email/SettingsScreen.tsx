// Email settings. A business sets the name its emails come from, where replies go, a footer line
// and whether its logo shows. The platform (Console) also sets its support address and the app
// download links invitations use. How sending works is explained, not hidden: the platform's
// sending domain verified in Resend, or the business's own once verified (EmailDomainCard,
// 20261226001); keys never reach the app.
import { useEffect, useState } from 'react';
import { TextInput, Field } from '../../components/shared/Input';
import { Switch } from '../../components/shared/Switch';
import { InfoFold } from '../../components/shared/InfoFold';
import { RotateCw } from 'lucide-react';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { getSupabase } from '../../services/supabaseClient';
import { cardClass, inputClass, primaryClass, ScreenHeading, secondaryClass, useLoad, ErrorBox } from '../marketing/shared';
import { loadEmailSettings, saveEmailSettings, type EmailSettings } from '../../services/emailAdmin';
import EmailDomainCard from '../../components/website/EmailDomainCard';
import BusinessEmailAddressCard from '../../components/website/BusinessEmailAddressCard';
import EmailReceivingCard from '../../components/website/EmailReceivingCard';
import { Loader } from '@/src/components/shared/Loader';

const FOOTER_MAX = 300;
const NAME_MAX = 70;
const FOOTER_ROWS = 2;

function Stat({ label, value, help }: { label: string; value: number | undefined; help: string }) {
  return (
    <div title={help} className="min-w-0 rounded-lg border border-app-border px-3 py-2">
      <div className="truncate text-xs text-app-text-muted">{label}</div>
      <div className="text-lg font-semibold tabular-nums text-app-text">{(value ?? 0).toLocaleString()}</div>
    </div>
  );
}

export default function SettingsScreen({ businessId, canEdit }: { businessId: string | null; canEdit: boolean }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const loaded = useLoad(() => loadEmailSettings(businessId), [businessId]);
  const [s, setS] = useState<EmailSettings>({});
  const [saving, setSaving] = useState(false);
  const [unblock, setUnblock] = useState('');
  useEffect(() => { if (loaded.data) setS(loaded.data); }, [loaded.data]);
  const set = <K extends keyof EmailSettings>(key: K, value: EmailSettings[K]) => setS((x) => ({ ...x, [key]: value }));
  const platform = businessId === null;

  const save = async () => {
    setSaving(true);
    try {
      await saveEmailSettings(businessId, s);
      showToast('Email', 'Email settings saved.', undefined, 'success');
      loaded.reload();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not save.'), undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  const unsuppress = async () => {
    try {
      const { error } = await getSupabase().rpc('platform_email_unsuppress', { p_email: unblock });
      if (error) throw error;
      showToast('Email', `${unblock} can get emails again.`, undefined, 'success');
      setUnblock('');
      loaded.reload();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not unblock it.'), undefined, 'error');
    }
  };

  if (loaded.error) return <ErrorBox message={loaded.error} onRetry={loaded.reload} />;
  if (!loaded.data) return <Loader />;
  const shop = loaded.data.shop;

  return (
    <div className="max-w-3xl space-y-4">
      <ScreenHeading
        title="Settings"
        actions={<button type="button" className={secondaryClass} onClick={loaded.reload}><RotateCw size={14} /> Refresh</button>}
      >
        {platform ? 'How platform emails look and where people can reach you.' : "How your business's emails look and where replies go."}
      </ScreenHeading>

      <section className={`${cardClass} space-y-3`}>
        <h3 className="text-sm font-semibold text-app-text">Sender</h3>
        <Field label="Sender name" hint={platform ? 'Shown as who platform emails are from.' : `Shown as who your emails are from. Empty: "${shop?.name ?? 'your business name'}".`}>
          <TextInput value={s.senderName ?? ''} maxLength={NAME_MAX} disabled={!canEdit} onChange={(e) => set('senderName', e.target.value)} placeholder={platform ? loaded.data.platformName ?? 'Denso' : shop?.name} />
        </Field>
        <Field label="Replies go to" hint={platform ? 'Where replies to platform emails arrive.' : `Empty: your business email${shop?.email ? ` (${shop.email})` : ''}.`}>
          <TextInput type="email" value={s.replyTo ?? ''} disabled={!canEdit} onChange={(e) => set('replyTo', e.target.value)} placeholder={shop?.email ?? 'support@example.com'} />
        </Field>
        <Field label="Footer line" hint="One short line under every email, e.g. opening hours or your KRA PIN.">
          <textarea className={inputClass} rows={FOOTER_ROWS} maxLength={FOOTER_MAX} disabled={!canEdit} value={s.footerNote ?? ''} onChange={(e) => set('footerNote', e.target.value)} />
        </Field>
        {!platform && (
          <Switch checked={s.showLogo ?? true} disabled={!canEdit} onChange={(v) => set('showLogo', v)} label="Show my logo"
            description={shop?.logo ? 'Your logo from Business settings, at the top of every email.' : 'Add a logo in Business settings first; until then emails show your initial.'} />
        )}
        {platform && (
          <>
            <Field label="Support email" hint="Shown in every platform email: 'Questions? Write to ...'">
              <TextInput type="email" value={s.supportEmail ?? ''} disabled={!canEdit} onChange={(e) => set('supportEmail', e.target.value)} />
            </Field>
            <p className="pt-1 text-xs text-app-text-muted">Invitation download links. Empty: the newest release's own files, read from latest.json.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Android (.apk)"><TextInput value={s.downloadAndroid ?? ''} disabled={!canEdit} onChange={(e) => set('downloadAndroid', e.target.value)} placeholder="https://" /></Field>
              <Field label="Windows (.exe)"><TextInput value={s.downloadWindows ?? ''} disabled={!canEdit} onChange={(e) => set('downloadWindows', e.target.value)} placeholder="https://" /></Field>
              <Field label="Linux (.AppImage)"><TextInput value={s.downloadLinux ?? ''} disabled={!canEdit} onChange={(e) => set('downloadLinux', e.target.value)} placeholder="https://" /></Field>
            </div>
          </>
        )}
        {canEdit && <button type="button" className={primaryClass} disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save settings'}</button>}
      </section>

      <section className={`${cardClass} space-y-3`}>
        <h3 className="text-sm font-semibold text-app-text">Sending</h3>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Waiting" value={loaded.data.queued} help="Emails in the queue, going within a minute." />
          <Stat label="Accepted" value={loaded.data.sentToday} help="Emails the email service accepted today." />
          <Stat label="Blocked" value={loaded.data.suppressed} help="Addresses that bounced or reported spam. Nothing more is sent to them." />
        </div>
        <InfoFold title="How sending works">
          <ul className="list-disc space-y-1 pl-5">
            <li>Emails are sent from the platform's verified domain, with a backup route if the main one is down.</li>
            <li>{platform ? 'Each kind of email has its own mailbox on that domain (orders@, payments@, team@ ...).' : 'Your emails carry your name and replies go to you. They come from your own domain once it is verified below; until then from the platform domain.'}</li>
            <li>Adverts stop at 80 a day so order, payment and account emails always fit in the daily allowance.</li>
            <li>An address that bounces or reports spam is blocked from then on.</li>
            {platform && <li>The domain's SPF, DKIM and DMARC are checked in the email provider's dashboard (Domains); the app can't read them.</li>}
          </ul>
        </InfoFold>
        {platform && canEdit && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Unblock an address" className="min-w-[14rem] flex-1">
              <TextInput type="email" value={unblock} onChange={(e) => setUnblock(e.target.value)} placeholder="name@example.com" />
            </Field>
            <button type="button" className={secondaryClass} disabled={!unblock.includes('@')} onClick={unsuppress}>Unblock</button>
          </div>
        )}
      </section>

      {!platform && businessId && <BusinessEmailAddressCard businessId={businessId} canManage={canEdit} />}
      {!platform && businessId && <EmailDomainCard businessId={businessId} />}
      {!platform && businessId && <EmailReceivingCard businessId={businessId} canManage={canEdit} />}
    </div>
  );
}
