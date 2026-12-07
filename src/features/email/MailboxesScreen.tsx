// Mailboxes: the addresses people can write to, and which roles read each one. Owners and Admins
// always read every mailbox; Managers, Cashiers and Riders need their role ticked here (and "Read the email inbox"
// in Roles). In the Console it is where receiving is switched on, by naming the domain Resend
// receives mail for.
import { useState } from 'react';
import { Copy } from 'lucide-react';
import { Checkbox } from '../../components/shared/Checkbox';
import { Switch } from '../../components/shared/Switch';
import { TextInput, Field } from '../../components/shared/Input';
import { copyText } from '../../components/shared/CopyRef';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { cardClass, ErrorBox, primaryClass, ScreenHeading, useLoad } from '../marketing/shared';
import {
  loadInboxOverview, saveInboundDomain, saveInboxReplies, saveMailboxRoles, type Mailbox,
} from '../../services/emailInbox';
import { Tabs } from '../../components/TabOptions';
import { SYSTEM_ROLES } from '../../utils/permissions';
import { Loader } from '@/src/components/shared/Loader';

/** The app's staff roles (Roles screen). Owners and Admins read everything; Suppliers never do. */
const NOT_OFFERED = new Set(['Owner', 'Admin', 'Supplier']);
const CHOOSABLE = Object.keys(SYSTEM_ROLES).filter((r) => !NOT_OFFERED.has(r));

function Address({ address }: { address: string | null }) {
  const showToast = useNotificationStore((s) => s.showToast);
  if (!address) return <p className="text-xs text-app-text-muted">No address until receiving is switched on.</p>;
  return (
    <button
      type="button"
      onClick={async () => { if (await copyText(address)) showToast('Email', 'Address copied.', undefined, 'success'); }}
      className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-app-bg px-2.5 py-1.5 font-mono text-xs text-app-text ring-1 ring-app-border hover:ring-brand-500 cursor-pointer"
    >
      <span className="[overflow-wrap:anywhere] text-left">{address}</span><Copy size={12} className="shrink-0" />
    </button>
  );
}

function MailboxRow({ businessId, m, canEdit, onSaved }: { businessId: string | null; m: Mailbox; canEdit: boolean; onSaved: () => void }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const [roles, setRoles] = useState<string[]>(m.roles);
  const [saving, setSaving] = useState(false);
  const changed = [...roles].sort().join() !== [...m.roles].sort().join();
  const toggle = (role: string, on: boolean) => setRoles((r) => (on ? [...r, role] : r.filter((x) => x !== role)));
  const save = async () => {
    if (!businessId) return;
    setSaving(true);
    try {
      await saveMailboxRoles(businessId, m.mailbox, roles);
      showToast('Email', `${m.label}: saved.`, undefined, 'success');
      onSaved();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not save.'), undefined, 'error');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="min-w-0 space-y-3 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-app-text">{m.label}</p>
          <p className="text-xs text-app-text-muted">{m.description}</p>
        </div>
        <p className="shrink-0 text-xs text-app-text-muted">
          {m.open} open {m.unread} unread
        </p>
      </div>
      <Address address={m.address} />
      {businessId && (
        <Field group label="Who else reads it">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            {CHOOSABLE.map((role) => (
              <Checkbox
                key={role}
                label={role}
                disabled={!canEdit}
                checked={roles.includes(role)}
                onChange={(on) => toggle(role, on)}
              />
            ))}
          </div>
        </Field>
      )}
      {canEdit && changed && (
        <button
          type="button"
          className={primaryClass}
          disabled={saving}
          onClick={save}
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
      )}
    </div>
  );
}

function DomainCard({ domain, onSaved }: { domain: string | null; onSaved: () => void }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const [value, setValue] = useState(domain ?? '');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await saveInboundDomain(value);
      showToast('Email', value.trim() ? 'Receiving is on.' : 'Receiving is off.', undefined, 'success');
      onSaved();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not save.'), undefined, 'error');
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className={`${cardClass} space-y-3`}>
      <Field label="Domain that receives mail" hint="The domain or subdomain whose MX record points to Resend, e.g. mail.yourshop.co.ke. Leave empty to stop receiving.">
        <TextInput value={value} onChange={(e) => setValue(e.target.value)} placeholder="mail.yourshop.co.ke" inputMode="url" autoCapitalize="none" />
      </Field>
      {value.trim() !== (domain ?? '') && (
        <button type="button" className={primaryClass} disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save'}</button>
      )}
    </section>
  );
}

export default function MailboxesScreen({ businessId }: { businessId: string | null }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const overview = useLoad(() => loadInboxOverview(businessId), [businessId]);
  const [savingReplies, setSavingReplies] = useState(false);
  const [tab, setTab] = useState<string | null>(null);
  if (overview.error) return <ErrorBox message={overview.error} onRetry={overview.reload} />;
  if (!overview.data) return <Loader label="Loading mailboxes…" />;
  const { domain, canManage, inboxReplies, mailboxes } = overview.data;
  const current = mailboxes.find((m) => m.mailbox === tab) ?? mailboxes[0];

  const setReplies = async (on: boolean) => {
    if (!businessId) return;
    setSavingReplies(true);
    try {
      await saveInboxReplies(businessId, on);
      overview.reload();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not save.'), undefined, 'error');
    } finally {
      setSavingReplies(false);
    }
  };

  return (
    <div className="space-y-4">
      <ScreenHeading title="Mailboxes">
        {businessId ? 'Your shop\'s email addresses and who reads each.' : 'The platform\'s addresses.'}
      </ScreenHeading>
      {!businessId && canManage && <DomainCard key={domain ?? ''} domain={domain} onSaved={overview.reload} />}
      {businessId && !domain && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-app-text">
          Receiving email isn't switched on for the platform yet. Until it is, replies go to your own reply-to address (Settings).
        </p>
      )}
      {businessId && domain && (
        <section className={cardClass}>
          <Switch
            checked={inboxReplies}
            disabled={!canManage || savingReplies}
            onChange={(v) => void setReplies(v)}
            label={<span className="font-semibold">Answers to our emails come here</span>}
            description="When a customer replies to a receipt, invoice or order email, it arrives in this inbox. Off: replies go to the reply-to address in Settings."
          />
        </section>
      )}
      {current && (
        <section className={`${cardClass} !p-0`}>
          <Tabs<string>
            tabs={mailboxes.map((m) => ({ id: m.mailbox, label: m.label }))}
            activeTab={current.mailbox}
            onChange={setTab}
            className="px-3 pt-3 !pb-3"
            tabClassName="shrink-0 rounded-full whitespace-nowrap"
          />
          <MailboxRow key={`${current.mailbox}:${current.roles.join()}`} businessId={businessId} m={current} canEdit={canManage} onSaved={overview.reload} />
        </section>
      )}
    </div>
  );
}
