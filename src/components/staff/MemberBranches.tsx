// "Branches they can work in" on a worker's record (20261231070, owner 2026-12-19). Ticking a
// branch lets the worker into it with the same role; they then switch branches from the top bar
// without signing out. Each tick saves at once. Shown only when the company has other branches.
import React, { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '../../services/supabaseClient';
import { toUserMessage } from '../../utils/userError';
import { Checkbox } from '../shared/Checkbox';
import { Loader } from '../shared/Loader';
import { useNotificationStore } from '../../stores/notificationStore';

interface MemberBranch {
  business_id: string;
  name: string;
  here: boolean;
  works_here: boolean;
  role: string | null;
  can_change: boolean;
}

/** "This branch" for the one being edited, else their role where they work. */
function branchNote(b: MemberBranch): string | undefined {
  if (b.here) return 'This branch';
  if (b.works_here && b.role) return b.role;
  return undefined;
}

export function MemberBranches({ businessId, userId, name }: {
  readonly businessId: string;
  readonly userId: string;
  readonly name: string;
}): React.JSX.Element | null {
  const toast = useNotificationStore((s) => s.showToast);
  const [list, setList] = useState<MemberBranch[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await getSupabase().rpc('get_member_branches', { p_business_id: businessId, p_user_id: userId });
    if (err) {
      setError(toUserMessage(err, "Couldn't load the branches."));
      return;
    }
    setError('');
    setList((data as MemberBranch[]) ?? []);
  }, [businessId, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (branch: MemberBranch, on: boolean): Promise<void> => {
    if (!list) return;
    const wanted = list
      .filter((b) => !b.here && (b.business_id === branch.business_id ? on : b.works_here))
      .map((b) => b.business_id);
    setSaving(branch.business_id);
    const { data, error: err } = await getSupabase().rpc('set_member_branches', {
      p_business_id: businessId, p_user_id: userId, p_branch_ids: wanted,
    });
    setSaving(null);
    if (err) {
      toast("Couldn't change branches", toUserMessage(err, 'Please try again.'), undefined, 'error');
      return;
    }
    setList((data as MemberBranch[]) ?? list);
    toast(on ? 'Branch added' : 'Branch removed',
      on ? `${name} can now switch to ${branch.name}.` : `${name} no longer works at ${branch.name}.`, undefined, 'success');
  };

  if (error) return <p className="text-[11px] text-red-600">{error}</p>;
  if (!list) return <Loader size="inline" px={14} />;
  if (list.length <= 1) return null;

  return (
    <div className="space-y-2 pt-2 border-t border-app-border/40">
      <div>
        <p className="text-[10px] text-app-text-muted font-bold">Branches they can work in</p>
        <p className="text-[11px] text-app-text-muted leading-snug">They switch between these from the top bar, without signing out.</p>
      </div>
      <div className="flex flex-col gap-2">
        {list.map((b) => (
          <div key={b.business_id} className="flex items-center gap-2">
            <Checkbox
              className="flex-1"
              checked={b.works_here}
              disabled={!b.can_change || saving !== null}
              onChange={(v) => void toggle(b, v)}
              label={b.name}
              description={branchNote(b)}
            />
            {saving === b.business_id && <Loader size="inline" px={12} />}
          </div>
        ))}
      </div>
    </div>
  );
}
