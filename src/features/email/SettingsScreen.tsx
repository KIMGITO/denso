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
import { ToolButton } from './ToolButton';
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

  // Checked here first so the person sees which box is wrong; the server checks the same
  // (email_admin_save_settings, 20261231065).
  const problem = (): string | null => {
    const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
    const plain = /[<>]/;
    if (s.replyTo?.trim() && !email.test(s.replyTo.trim())) return 'Replies go to: enter a full email address, like help@yourshop.co.ke.';
    if (plain.test(s.senderName ?? '')) return 'Sender name: use plain text, the signs < and > aren\'t allowed.';
    if (plain.test(s.footerNote ?? '')) return 'Footer line: use plain text, the signs < and > aren\'t allowed.';
    if (platform) {
      if (s.supportEmail?.trim() && !email.test(s.supportEmail.trim())) return 'Support email: enter a full email address, like support@denso.co.ke.';
      const links: [string, string | null | undefined][] = [['Android', s.downloadAndroid], ['Windows', s.downloadWindows], ['Linux', s.downloadLinux]];
      for (const [name, link] of links) {
        if (link?.trim() && !link.trim().startsWith('https://')) return `${name} download link: it must start with https (secure link).`;
      }
    }
    return null;
  };

  const save = async () => {
    const wrong = problem();
    if (wrong) { showToast('Email', wrong, undefined, 'error'); return; }
    setSaving(true);
    try {
      await saveEmailSettings(businessId, s);
      showToast('Email', 'Email settings saved.', undefined, 'success');
      loaded.reload();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not save the email settings. Check your connection and try again.'), undefined, 'error');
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
      <div className="flex items-start justify-between gap-3">
        <ScreenHeading title="Settings">
          {platform ? 'How platform emails look and who to reach.' : 'How your emails look and where replies go.'}
        </ScreenHeading>
        <ToolButton label="Refresh" onClick={loaded.reload}><RotateCw size={16} /></ToolButton>
      </div>

      <section className={`${cardClass} space-y-3`}>
        <h3 className="text-sm font-semibold text-app-text">Sender</h3>
        <Field label="Sender name" hint={platform ? 'The name people see in their inbox, e.g. "Denso POS". Empty: the platform name.' : `Shown as the sender. Empty: "${shop?.name ?? 'your business name'}".`}>
          <TextInput value={s.senderName ?? ''} maxLength={NAME_MAX} disabled={!canEdit} onChange={(e) => set('senderName', e.target.value)} placeholder={platform ? loaded.data.platformName ?? 'Denso POS' : shop?.name} />
        </Field>
        <Field label="Replies go to" hint={platform ? 'When someone presses Reply, it goes here. Use an inbox you read, e.g. help@denso.co.ke.' : `Empty: your business email${shop?.email ? ` (${shop.email})` : ''}.`}>
          <TextInput type="email" value={s.replyTo ?? ''} disabled={!canEdit} onChange={(e) => set('replyTo', e.target.value)} placeholder={shop?.email ?? 'support@example.com'} />
        </Field>
        <Field label="Footer line" hint={platform ? 'One short line at the bottom, e.g. "Denso POS, Nairobi, Kenya". Optional.' : 'One short line under every email.'}>
          <textarea className={inputClass} rows={FOOTER_ROWS} maxLength={FOOTER_MAX} disabled={!canEdit} value={s.footerNote ?? ''} onChange={(e) => set('footerNote', e.target.value)} />
        </Field>
        {!platform && (
          <Switch checked={s.showLogo ?? true} disabled={!canEdit} onChange={(v) => set('showLogo', v)} label="Show my logo"
            description={shop?.logo ? 'Your logo from Business settings, at the top.' : 'Add a logo in Business settings first.'} />
        )}
        {platform && (
          <>
            <Field label="Support email" hint="Shown in every platform email as 'Questions? Write to ...'. Can be the same as Replies go to.">
              <TextInput type="email" value={s.supportEmail ?? ''} disabled={!canEdit} onChange={(e) => set('supportEmail', e.target.value)} />
            </Field>
            <p className="pt-1 text-xs text-app-text-muted">Invitation download links. Empty: newest release.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Android (.apk)"><TextInput value={s.downloadAndroid ?? ''} disabled={!canEdit} onChange={(e) => set('downloadAndroid', e.target.value)} placeholder="https://" /></Field>
              <Field label="Windows (.exe)"><TextInput value={s.downloadWindows ?? ''} disabled={!canEdit} onChange={(e) => set('downloadWindows', e.target.value)} placeholder="https://" /></Field>
              <Field label="Linux (.AppImage)"><TextInput value={s.downloadLinux ?? ''} disabled={!canEdit} onChange={(e) => set('downloadLinux', e.target.value)} placeholder="https://" /></Field>
            </div>
          </>
        )}
        {canEdit && <div className="flex justify-end"><button type="button" className={primaryClass} disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save settings'}</button></div>}
      </section>

      <section className={`${cardClass} space-y-3`}>
        <h3 className="text-sm font-semibold text-app-text">Sending</h3>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Waiting" value={loaded.data.queued} help="Emails in the queue, going within a minute." />
          <Stat label="Accepted" value={loaded.data.sentToday} help="Emails the email service accepted today." />
          <Stat label="Blocked" value={loaded.data.suppressed} help="Bounced or spam addresses. Nothing more is sent." />
        </div>
        <InfoFold title="How sending works">
          <ul className="list-disc space-y-1 pl-5">
            <li>Sent from the verified platform domain, with backup.</li>
            <li>{platform ? 'Each email kind has its own mailbox.' : 'Replies come to you. Own domain once verified.'}</li>
            <li>Adverts stop at 80 a day.</li>
            <li>A bounced or spam address is blocked afterwards.</li>
            {platform && <li>SPF, DKIM and DMARC: check your email provider.</li>}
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
