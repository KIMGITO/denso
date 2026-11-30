// Someone in more than one branch picks the one they are working in, grouped by company.
import React from 'react';
import { useAppStore } from '../../stores/appStore';
import { setConsoleOpen } from '../../utils/platformConsole';
import { WorkspaceSwitcher } from '../../components/workspace/WorkspaceSwitcher';
import type { User } from '../../types';

export function BranchChooser({
  currentUser,
  companyNames,
  isPlatformAdmin,
  onCloseBranchChooser,
}: {
  currentUser: User;
  /** Company names for the headings, by tenant id. */
  companyNames: Record<string, string>;
  isPlatformAdmin: boolean;
  onCloseBranchChooser: () => void;
}) {
  const { logout } = useAppStore();
  return (
    <div className="space-y-4 animate-fade-in">
      <div className="text-center space-y-1">
        <h2 className="text-xs font-semibold text-amber-600">
          Choose where to work
        </h2>
        <p className="text-[10px] text-slate-500">
          You work in more than one place. Your role is shown for each; you can switch later without signing out.
        </p>
      </div>

      <div className="max-h-[360px] overflow-y-auto">
        <WorkspaceSwitcher pickOnly showPlatformEntry={false} onSwitched={onCloseBranchChooser} />
      </div>

      {isPlatformAdmin && (
        <button
          type="button"
          onClick={() => setConsoleOpen(true)}
          className="w-full py-2.5 border border-amber-500/40 hover:bg-amber-500/10 text-amber-700 font-bold rounded-xl text-xs transition"
        >
          Platform administration
        </button>
      )}
      <button
        onClick={() => logout()}
        className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition tracking-wide"
      >
        Log Out / Back to Login
      </button>
    </div>
  );
}
