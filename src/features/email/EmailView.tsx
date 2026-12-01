// Email workspace: the emails this business (or, in the Console, the platform) sends, each part
// on its own screen beside a sidebar (a scrolling row on phones), like Marketing and Website.
//   Templates   every email, what it's for, edit its words, preview on desktop and phone
//   Automation  which automatic emails go, after how long, how often, to which roles
//   Logs        every email sent or tried, with what happened to it
//   Settings    sender name, reply-to, footer, and how sending is set up
// Opening it needs business.update or communication.view; the database checks every change again.
import React, { useState } from 'react';
import { FileText, History, Settings2, Workflow } from 'lucide-react';
import { useBusinessStore } from '../../stores/businessStore';
import { useAuthStore } from '../../stores/authStore';
import { hasRolePermission } from '../../utils/permissions';
import { useLoad, ErrorBox } from '../marketing/shared';
import { loadEmailKinds } from '../../services/emailAdmin';
import TemplatesScreen from './TemplatesScreen';
import TemplateEditor from './TemplateEditor';
import AutomationScreen from './AutomationScreen';
import LogsScreen from './LogsScreen';
import SettingsScreen from './SettingsScreen';

export type EmailScreenId = 'templates' | 'automation' | 'logs' | 'settings';

const SCREENS: { id: EmailScreenId; label: string; icon: React.ElementType }[] = [
  { id: 'templates', label: 'Templates', icon: FileText },
  { id: 'automation', label: 'Automation', icon: Workflow },
  { id: 'logs', label: 'Logs', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings2 },
];

/** businessId null: the platform's own emails (Console). */
export function EmailWorkspace({ businessId, canEdit, embedded = false }: { businessId: string | null; canEdit: boolean; embedded?: boolean }) {
  const [screen, setScreen] = useState<EmailScreenId>('templates');
  const [editing, setEditing] = useState<string | null>(null);
  const kinds = useLoad(() => loadEmailKinds(businessId), [businessId]);
  const go = (s: EmailScreenId) => { setEditing(null); setScreen(s); };

  const body = (() => {
    if (kinds.error) return <ErrorBox message={kinds.error} onRetry={kinds.reload} />;
    if (!kinds.data) return <p className="text-sm text-app-text-muted">Loading emails...</p>;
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
    const screens: Record<EmailScreenId, () => React.ReactNode> = {
      templates: () => <TemplatesScreen kinds={kinds.data!} onOpen={setEditing} platform={businessId === null} />,
      automation: () => <AutomationScreen businessId={businessId} kinds={kinds.data!} canEdit={canEdit} onSaved={kinds.reload} />,
      logs: () => <LogsScreen businessId={businessId} kinds={kinds.data!} canEdit={canEdit} />,
      settings: () => <SettingsScreen businessId={businessId} canEdit={canEdit} />,
    };
    return screens[screen]();
  })();

  return (
    <div className={`flex flex-col lg:flex-row ${embedded ? 'min-h-[32rem]' : 'h-full'}`}>
      <nav aria-label="Email" className="shrink-0 border-b border-app-border lg:w-56 lg:border-b-0 lg:border-r">
        <h1 className="hidden px-4 pb-2 pt-5 font-display text-xl font-bold text-app-text lg:block">{businessId ? 'Email' : 'Platform email'}</h1>
        <ul className="no-scrollbar flex gap-1 overflow-x-auto p-2 lg:flex-col lg:overflow-visible">
          {SCREENS.map((s) => {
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
  const canEdit = useCanEditEmail();
  if (!businessId) return <p className="p-6 text-sm text-app-text-muted">Choose a business first.</p>;
  return <EmailWorkspace key={businessId} businessId={businessId} canEdit={canEdit} />;
}

/** business.update changes emails; communication.view can only read them (the database checks again). */
function useCanEditEmail(): boolean {
  const role = useAuthStore((s) => s.currentEmployee?.role);
  return !!role && hasRolePermission(role, 'business.update');
}
