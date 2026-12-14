// Email workspace: the emails this business (or, in the Console, the platform) sends and gets,
// each part on its own screen beside a sidebar (a scrolling row on phones), like Marketing and Website.
//   Inbox       emails people sent, by mailbox; read and answer them (email.inbox / email.reply)
//   Compose     emails you write to workers, or (Console) to company owners (email.send_workers)
//   Mailboxes   the addresses, and which roles read each one
//   Templates   every email, what it's for, edit its words, preview on desktop and phone
//   Automation  which automatic emails go, after how long, how often, to which roles
//   Logs        every email sent or tried, with what happened to it
//   Settings    sender name, reply-to, footer, and how sending is set up
// The inbox needs email.inbox (only the mailboxes the role is given) or business.update; the rest
// needs business.update or communication.view. The database checks every read and change again.
import React, { useState } from 'react';
import { FileText, History, Inbox, Mailbox as MailboxIcon, PenLine, Settings2, Workflow } from 'lucide-react';
import { useBusinessStore } from '../../stores/businessStore';
import { useAuthStore } from '../../stores/authStore';
import { useEmailInboxStore } from '../../stores/emailInboxStore';
import { hasRolePermission } from '../../utils/permissions';
import CountBadge from '../../components/shared/CountBadge';
import { useLoad, ErrorBox } from '../marketing/shared';
import { loadEmailKinds } from '../../services/emailAdmin';
import TemplatesScreen from './TemplatesScreen';
import TemplateEditor from './TemplateEditor';
import AutomationScreen from './AutomationScreen';
import LogsScreen from './LogsScreen';
import SettingsScreen from './SettingsScreen';
import InboxScreen from './InboxScreen';
import MailboxesScreen from './MailboxesScreen';
import ComposeScreen from './ComposeScreen';
import { Loader } from '@/src/components/shared/Loader';

export type EmailScreenId = 'inbox' | 'compose' | 'mailboxes' | 'templates' | 'automation' | 'logs' | 'settings';

/** inbox: anyone who reads a mailbox. manage: business.update. admin: the sending screens. */
type Needs = 'inbox' | 'send' | 'manage' | 'admin';
const SCREENS: { id: EmailScreenId; label: string; icon: React.ElementType; needs: Needs }[] = [
  { id: 'inbox', label: 'Inbox', icon: Inbox, needs: 'inbox' },
  { id: 'compose', label: 'Compose', icon: PenLine, needs: 'send' },
  { id: 'mailboxes', label: 'Mailboxes', icon: MailboxIcon, needs: 'manage' },
  { id: 'templates', label: 'Templates', icon: FileText, needs: 'admin' },
  { id: 'automation', label: 'Automation', icon: Workflow, needs: 'admin' },
  { id: 'logs', label: 'Logs', icon: History, needs: 'admin' },
  { id: 'settings', label: 'Settings', icon: Settings2, needs: 'admin' },
];

/** businessId null: the platform's own emails (Console). */
export function EmailWorkspace({ businessId, canEdit, embedded = false, canInbox = true, canAdmin = true, canSend = true, unread = 0, onUnreadChanged }: {
  businessId: string | null;
  canEdit: boolean;
  embedded?: boolean;
  /** Reads at least the mailboxes its role is given. */
  canInbox?: boolean;
  /** Sees the sending screens (templates, automation, logs, settings). Mailboxes need canEdit. */
  canAdmin?: boolean;
  /** Writes emails to workers (Console: to company owners). */
  canSend?: boolean;
  /** The Inbox badge, and how to count it again after a conversation is opened. */
  unread?: number;
  onUnreadChanged?: () => void;
}) {
  const allowed: Record<Needs, boolean> = { inbox: canInbox, send: canSend, manage: canEdit, admin: canAdmin };
  const screens = SCREENS.filter((x) => allowed[x.needs]);
  const [screen, setScreen] = useState<EmailScreenId>(screens[0]?.id ?? 'inbox');
  const [editing, setEditing] = useState<string | null>(null);
  // Someone who only reads the inbox can't load the sending screens' list (the database says no).
  const kinds = useLoad(() => (canAdmin ? loadEmailKinds(businessId) : Promise.resolve([])), [businessId, canAdmin]);
  const go = (s: EmailScreenId) => { setEditing(null); setScreen(s); };

  const body = (() => {
    if (screen === 'inbox') return <InboxScreen businessId={businessId} onOpenMailboxes={canEdit ? () => go('mailboxes') : undefined} onUnreadChanged={onUnreadChanged} />;
    if (screen === 'compose') return <ComposeScreen businessId={businessId} />;
    if (screen === 'mailboxes') return <MailboxesScreen businessId={businessId} />;
    if (kinds.error) return <ErrorBox message={kinds.error} onRetry={kinds.reload} />;
    if (!kinds.data) return <Loader label="Loading emails…" />;
    const editingKind = editing ? kinds.data.find((k) => k.kind === editing) : undefined;
    if (screen === 'templates' && editingKind) {
      return (
        <TemplateEditor
          key={`${businessId}:${editingKind.kind}`}
          businessId={businessId}
          info={editingKind}
          canEdit={canEdit}
          onClose={() => setEditing(null)}
          onSaved={kinds.reload}
        />
      );
    }
    const views: Record<Exclude<EmailScreenId, 'inbox' | 'compose' | 'mailboxes'>, () => React.ReactNode> = {
      templates: () => <TemplatesScreen kinds={kinds.data!} onOpen={setEditing} platform={businessId === null} />,
      automation: () => <AutomationScreen businessId={businessId} kinds={kinds.data!} canEdit={canEdit} onSaved={kinds.reload} />,
      logs: () => <LogsScreen businessId={businessId} kinds={kinds.data!} canEdit={canEdit} />,
      settings: () => <SettingsScreen businessId={businessId} canEdit={canEdit} />,
    };
    return views[screen]();
  })();

  return (
    <div className={`flex flex-col lg:flex-row ${embedded ? 'min-h-[32rem]' : 'h-full'}`}>
      <nav aria-label="Email" className="shrink-0 border-b border-app-border lg:w-56 lg:border-b-0 lg:border-r">
        <h1 className="hidden px-4 pb-2 pt-5 font-display text-xl font-bold text-app-text lg:block">{businessId ? 'Email' : 'Platform email'}</h1>
        <ul className="no-scrollbar flex gap-1 overflow-x-auto p-2 lg:flex-col lg:overflow-visible">
          {screens.map((s) => {
            const on = s.id === screen;
            const Icon = s.icon;
            return (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={on ? 'page' : undefined}
                  onClick={() => go(s.id)}
                  className={`flex min-h-10 w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition ${on ? 'bg-brand-500/15 text-app-text' : 'text-app-text-muted hover:bg-app-bg hover:text-app-text'}`}
                >
                  <Icon size={16} className={on ? 'text-brand-500' : ''} /> {s.label}
                  {s.id === 'inbox' && <CountBadge count={unread} label={`${unread} unread`} className="ml-auto" />}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className={`min-w-0 flex-1 p-4 sm:p-6 ${embedded ? '' : 'overflow-y-auto pb-nav'}`}>{body}</div>
    </div>
  );
}

/** The Email screen in the app: the open business's emails. */
export default function EmailView() {
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const role = useAuthStore((s) => s.currentEmployee?.role);
  const unread = useEmailInboxStore((s) => s.unread);
  const refreshUnread = useEmailInboxStore((s) => s.refresh);
  if (!businessId) return <p className="p-6 text-sm text-app-text-muted">Choose a business first.</p>;
  // business.update changes emails; communication.view only reads them; email.inbox reads the
  // mailboxes the role is given. The database checks each again.
  const can = (code: Parameters<typeof hasRolePermission>[1]) => !!role && hasRolePermission(role, code);
  const canEdit = can('business.update');
  return (
    <EmailWorkspace
      key={businessId}
      businessId={businessId}
      canEdit={canEdit}
      canInbox={canEdit || can('email.inbox')}
      canAdmin={canEdit || can('communication.view')}
      canSend={can('email.send_workers')}
      unread={unread}
      onUnreadChanged={refreshUnread}
    />
  );
}
