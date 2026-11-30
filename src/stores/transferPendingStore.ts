// src/stores/transferPendingStore.ts
// Stock transfers that need this branch to act: stock on the way to us (to receive) and
// requests another branch made of us (to send). Same RPC and realtime tables as the
// Transfers screen; opening the screen changes nothing, only receiving/sending clears them.
import { create } from 'zustand';
import { getSupabase } from '../services/supabaseClient';
import { toUuid } from '../utils/idUtils';
import { onBranchChange, useBusinessStore } from './businessStore';

let channelCleanup: (() => void) | null = null;
let branchHooked = false;
let loadSeq = 0;

interface State {
  pendingCount: number;
  start: () => void;
  stop: () => void;
}

export function isTransferPending(row: { status?: string; direction?: string }): boolean {
  return (row.status === 'in_transit' && row.direction === 'in') || (row.status === 'requested' && row.direction === 'out');
}

export const useTransferPendingStore = create<State>((set) => {
  const load = async (businessId: string) => {
    const seq = ++loadSeq;
    const { data, error } = await getSupabase().rpc('list_stock_transfers', { p_business_id: toUuid(businessId), p_limit: 200 });
    // A newer load (or a branch switch) wins; an error keeps the last good count.
    if (seq !== loadSeq || error) return;
    const rows = Array.isArray(data) ? (data as Array<{ status?: string; direction?: string }>) : [];
    set({ pendingCount: rows.filter(isTransferPending).length });
  };
  const subscribe = () => {
    channelCleanup?.();
    channelCleanup = null;
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;
    const id = toUuid(businessId);
    void load(businessId);
    const channel = getSupabase()
      .channel(`nav-transfers-${id}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_transfers', filter: `from_business_id=eq.${id}` }, () => void load(businessId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_transfers', filter: `to_business_id=eq.${id}` }, () => void load(businessId))
      .subscribe();
    channelCleanup = () => void getSupabase().removeChannel(channel);
  };
  return {
    pendingCount: 0,
    start: () => {
      if (channelCleanup) return;
      subscribe();
      if (!branchHooked) {
        branchHooked = true;
        onBranchChange(() => {
          loadSeq++;
          set({ pendingCount: 0 });
          if (channelCleanup) subscribe();
        });
      }
    },
    stop: () => {
      loadSeq++;
      channelCleanup?.();
      channelCleanup = null;
      set({ pendingCount: 0 });
    },
  };
});
