// src/components/workspace/WorkspaceSwitcher.tsx
// Every business the signed-in person works in, with their role in each, grouped by company.
// Picking one asks the server first (open_workspace), then the whole app changes over: team,
// role, screens, modules, branch data and live updates (see authStore.switchBusiness).
// Platform administration is its own entry, never a role in this list: the console checks
// platform_admins on the server for every call.
import React, { useEffect, useMemo, useState } from 'react';
import { Building2, Check, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { fetchWorkspaces } from '../../services/team';
import { WorkspaceLogo } from '../../app/WorkspaceLogo';
import { StatusPill } from '../../features/console/common';
import { appDialog } from '../AppDialog';
import { setConsoleOpen } from '../../utils/platformConsole';
import { toUserMessage } from '../../utils/userError';
import type { Workspace } from '../../types';
import { Loader } from '@/src/components/shared/Loader';
import StartCompanySheet from '../../features/business/StartCompanySheet';

interface Props {
  /** After a successful switch (close the sheet). */
  readonly onSwitched?: () => void;
  /** Extra controls on a row (branch settings), given that row's workspace. */
  readonly renderExtra?: (ws: Workspace) => React.ReactNode;
  /** Show the Platform console entry for platform admins. */
  readonly showPlatformEntry?: boolean;
  /** At start-up nothing is open yet: one list to pick from, no "Open now". */
  readonly pickOnly?: boolean;
}

// Roles that can't leave a business from here: the owner hands it over first; support ends in the console.
const CANT_LEAVE: ReadonlySet<string> = new Set(['Owner', 'Support']);

export function WorkspaceSwitcher({ onSwitched, renderExtra, showPlatformEntry = true, pickOnly = false }: Props): React.ReactElement {
  const { memberships, businesses, currentUser, currentBusinessId, switchBusiness, switchingBusinessId, leaveBusiness, showToast } = useAppStore();
  const [serverList, setServerList] = useState<readonly Workspace[] | null>(null);
  const [platformAdmin, setPlatformAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  // The server's list (with each role and company); reloaded whenever my memberships change.
  useEffect(() => {
    let live = true;
    const load = async (): Promise<void> => {
      setLoading(true);
      try {
        const res = await fetchWorkspaces();
        if (live && res) {
          setServerList(res.workspaces);
          setPlatformAdmin(res.platformAdmin);
        }
      } catch {
        // Keep the sign-in list below; switching still asks the server.
      } finally {
        if (live) setLoading(false);
      }
    };
    void load();
    return () => {
      live = false;
    };
  }, [memberships, currentUser?.id]);

  // Until it arrives (or on an older database): the memberships loaded at sign-in.
  const workspaces: readonly Workspace[] = useMemo(() => {
    if (serverList) return serverList;
    return memberships
      .filter((m) => m.userId === currentUser?.id && m.status === 'Active')
      .map((m) => {
        const biz = businesses.find((b) => b.id === m.businessId);
        return { businessId: m.businessId, name: biz?.name || 'Business', logoUrl: biz?.logoUrl || null, tenantId: biz?.tenantId || null, company: null, role: m.role, jobTitle: null };
      });
  }, [serverList, memberships, businesses, currentUser?.id]);

  const companies = useMemo(() => new Set(workspaces.map((w) => w.tenantId || w.businessId)).size, [workspaces]);
  const current = workspaces.find((w) => w.businessId === currentBusinessId);
  const others = workspaces.filter((w) => w.businessId !== currentBusinessId);
  // Branch switching (same company: the operating location changes) is kept apart from business
  // switching (another company: the tenant changes). Each row is its own membership, so a
  // branch-only employee sees only the branches they were added to; open_workspace checks again.
  const companyOf = (w: Workspace) => w.tenantId || w.businessId;
  const branches = current ? others.filter((w) => companyOf(w) === companyOf(current)) : [];
  const otherBusinesses = others.filter((w) => !branches.includes(w));

  // The open one too: at start-up, picking it is the choice.
  const open = async (ws: Workspace) => {
    if (await switchBusiness(ws.businessId)) onSwitched?.();
  };

  const leave = async (ws: Workspace) => {
    const ok = await appDialog.confirm({
      title: `Leave ${ws.name}?`,
      message: 'You lose access at once. Your account and others stay.',
      confirmLabel: 'Leave',
      destructive: true,
    });
    if (!ok) return;
    setLeaving(ws.businessId);
    try {
      await leaveBusiness(ws.businessId);
    } catch (err) {
      showToast("Couldn't leave", toUserMessage(err, "Couldn't leave the business."), undefined, 'error');
    } finally {
      setLeaving(null);
    }
  };

  const row = (ws: Workspace, index: number, list: readonly Workspace[]) => {
    const active = !pickOnly && ws.businessId === currentBusinessId;
    const busy = switchingBusinessId === ws.businessId;
    const startsCompany = companies > 1 && ws.company && (index === 0 || list[index - 1].company !== ws.company);
    return (
      <React.Fragment key={ws.businessId}>
        {startsCompany && <h4 className="text-[11px] font-semibold text-app-text-muted pt-2">{ws.company}</h4>}
        <div
          className={`flex items-center gap-2 rounded-2xl border p-2.5 transition-colors ${
            active ? 'border-amber-500 bg-amber-500/10' : 'border-app-border hover:border-amber-500/40'
          }`}
        >
          <button
            type="button"
            onClick={() => open(ws)}
            disabled={!!switchingBusinessId}
            aria-current={active ? 'true' : undefined}
            className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer disabled:cursor-wait"
          >
            <WorkspaceLogo logoUrl={ws.logoUrl || undefined} name={ws.name} />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-app-text truncate">{ws.name}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">{ws.role}</span>
                {ws.jobTitle && <span className="text-[11px] text-app-text-muted truncate">{ws.jobTitle}</span>}
                {ws.billing && <StatusPill {...ws.billing} />}
              </span>
            </span>
            {busy && <Loader size="inline" px={14} className="shrink-0" />}
            {active && !busy && <Check size={16} className="text-amber-600 shrink-0" aria-label="Open now" />}
          </button>
          {renderExtra?.(ws)}
          {!CANT_LEAVE.has(ws.role) && (
            <button
              type="button"
              onClick={() => leave(ws)}
              disabled={leaving === ws.businessId || !!switchingBusinessId}
              title={`Leave ${ws.name}`}
              aria-label={`Leave ${ws.name}`}
              className="p-1.5 rounded-lg text-app-text-muted hover:text-red-600 hover:bg-red-500/10 disabled:opacity-50 shrink-0"
            >
              <LogOut size={13} />
            </button>
          )}
        </div>
      </React.Fragment>
    );
  };

  if (pickOnly) {
    return (
      <div className="flex flex-col gap-2" aria-busy={!!switchingBusinessId || undefined}>
        {workspaces.map((ws, i) => row(ws, i, workspaces))}
        {workspaces.length === 0 && <p className="text-[11px] text-app-text-muted">{loading ? 'Loading…' : 'No businesses yet.'}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2" aria-busy={!!switchingBusinessId || undefined}>
      {current && (
        <>
          <h4 className="text-[11px] font-semibold text-app-text-muted">Open now</h4>
          {row(current, 0, [current])}
        </>
      )}
      {branches.length > 0 && (
        <>
          <h4 className="text-[11px] font-semibold text-app-text-muted pt-2">Branches of {current?.company || current?.name}</h4>
          {branches.map((ws, i) => row(ws, i, branches))}
        </>
      )}
      <h4 className="text-[11px] font-semibold text-app-text-muted pt-2">
        {otherBusinesses.length > 0 ? 'Your other businesses' : 'Other businesses'}
      </h4>
      {otherBusinesses.length > 0 ? (
        otherBusinesses.map((ws, i) => row(ws, i, otherBusinesses))
      ) : branches.length > 0 ? (
        <p className="text-[11px] text-app-text-muted">{loading ? 'Loading…' : 'None yet. Invitations appear here.'}</p>
      ) : (
        <p className="text-[11px] text-app-text-muted rounded-2xl border border-dashed border-app-border p-3">
          {loading ? 'Loading…' : 'Invitations from other businesses appear here.'}
        </p>
      )}
      {/* Any role may start a company of their own; they own it and keep their place here. */}
      <button
        type="button"
        onClick={() => setStarting(true)}
        className="mt-2 w-full flex items-center gap-2 justify-center py-2.5 rounded-xl border border-dashed border-amber-500/50 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 text-xs font-semibold"
      >
        <Building2 size={14} aria-hidden /> Start your own company
      </button>
      {starting && <StartCompanySheet onClose={() => setStarting(false)} />}
      {showPlatformEntry && platformAdmin && (
        <button
          type="button"
          onClick={() => setConsoleOpen(true)}
          className="mt-2 w-full flex items-center gap-2 justify-center py-2.5 rounded-xl border border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 text-xs font-semibold"
        >
          <ShieldCheck size={14} /> Platform administration
        </button>
      )}
    </div>
  );
}

export default WorkspaceSwitcher;
