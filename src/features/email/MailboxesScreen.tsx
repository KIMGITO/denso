// Mailboxes: the addresses people can write to, and which roles read each one. Owners and Admins
// always read every mailbox; Managers, Cashiers and Riders need their role ticked here (and "Read the email inbox"
// in Roles). In the Console it is where receiving is switched on, by naming the domain Resend
// receives mail for.
import { useEffect, useState } from 'react';
import { Copy, Plus, RotateCw, Trash2 } from 'lucide-react';
import { Switch } from '../../components/shared/Switch';
import { TextInput, Field } from '../../components/shared/Input';
import { copyText } from '../../components/shared/CopyRef';
import { useNotificationStore } from '../../stores/notificationStore';
import { toUserMessage } from '../../utils/userError';
import { cardClass, ErrorBox, primaryClass, ScreenHeading, secondaryClass, useLoad } from '../marketing/shared';
import {
  loadInboundDomains, loadInboxOverview, loadUnfiled, saveInboundDomains, saveInboxReplies, saveMailboxRoles, type Mailbox,
} from '../../services/emailInbox';
import { Tabs } from '../../components/TabOptions';
import { RoleCheckboxes } from '../../components/shared/RoleCheckboxes';
import { when } from './labels';
import { Loader } from '@/src/components/shared/Loader';

/** Owners and Admins read every mailbox; Suppliers never do. */
const NOT_OFFERED = ['Owner', 'Admin', 'Supplier'] as const;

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
          <RoleCheckboxes value={roles} onChange={setRoles} exclude={NOT_OFFERED} disabled={!canEdit} />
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

function DomainCard({ onSaved }: { onSaved: () => void }) {
  const showToast = useNotificationStore((s) => s.showToast);
  const loaded = useLoad(loadInboundDomains, []);
  const [list, setList] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (loaded.data) setList(loaded.data.length ? loaded.data : ['']); }, [loaded.data]);
  if (loaded.error) return <ErrorBox message={loaded.error} onRetry={loaded.reload} />;
  if (!list) return <Loader />;
  const clean = list.map((d) => d.trim().toLowerCase()).filter(Boolean);
  const changed = clean.join() !== (loaded.data ?? []).join();
  const save = async () => {
    setSaving(true);
    try {
      await saveInboundDomains(clean);
      showToast('Email', clean.length ? 'Receiving domains saved.' : 'Receiving is off.', undefined, 'success');
      loaded.reload();
      onSaved();
    } catch (e) {
      showToast('Email', toUserMessage(e, 'Could not save.'), undefined, 'error');
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className={`${cardClass} space-y-3`}>
      <Field group label="Domains that receive mail" hint="Each domain's MX record must point to Resend (Resend > Domains > Receiving). The first is the main one: addresses we give out use it. Mail to the others is filed the same way. Leave empty to stop receiving.">
        <div className="space-y-2">
          {list.map((d, i) => (
            <div key={i} className="flex items-center gap-2">
              <TextInput value={d} onChange={(e) => setList(list.map((x, j) => (j === i ? e.target.value : x)))}
                placeholder={i === 0 ? 'mail.yourshop.co.ke' : 'yourshop.co.ke'} inputMode="url" autoCapitalize="none" />
              {list.length > 1 && (
                <button type="button" aria-label={`Remove ${d || 'domain'}`} className={secondaryClass} onClick={() => setList(list.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              )}
            </div>
          ))}
          <button type="button" className={secondaryClass} onClick={() => setList([...list, ''])}><Plus size={14} /> Add a domain</button>
        </div>
      </Field>
      {changed && <button type="button" className={primaryClass} disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save'}</button>}
    </section>
  );
}

/** Mail that arrived but could not be filed (platform only), so nothing disappears unseen. */
function UnfiledCard() {
  const loaded = useLoad(loadUnfiled, []);
  if (loaded.error) return <ErrorBox message={loaded.error} onRetry={loaded.reload} />;
  if (!loaded.data) return <Loader />;
  return (
    <section className={`${cardClass} !p-0`}>
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <h3 className="text-sm font-semibold text-app-text">Not filed</h3>
        <button type="button" className={secondaryClass} onClick={loaded.reload}><RotateCw size={14} /> Refresh</button>
      </div>
      {loaded.data.length === 0 ? (
        <p className="border-t border-app-border px-4 py-3 text-sm text-app-text-muted">Nothing is being dropped. Mail that can't be filed shows here with the reason.</p>
      ) : (
        <ul className="divide-y divide-app-border border-t border-app-border">
          {loaded.data.map((r) => (
            <li key={r.id} className="min-w-0 space-y-0.5 px-4 py-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium text-app-text">{r.subject || '(no subject)'}</span>
                <span className="shrink-0 text-xs text-app-text-muted">{when(r.receivedAt)}</span>
              </div>
              <p className="truncate text-xs text-app-text-muted">From {r.from || 'unknown'} to {r.to.join(', ') || 'nobody'}</p>
              <p className="text-xs text-amber-700 dark:text-amber-300">{r.reason}</p>
            </li>
          ))}
        </ul>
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
      {!businessId && canManage && <DomainCard onSaved={overview.reload} />}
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
      {!businessId && canManage && <UnfiledCard />}
    </div>
  );
}
