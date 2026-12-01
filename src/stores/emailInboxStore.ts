// src/stores/emailInboxStore.ts
// Unread email conversations for the open business: open conversations with mail this person
// hasn't opened, in the mailboxes their role reads (email_inbox_unread_count). Live: the
// email_threads table only shows a person the conversations they may read, so its changes are
// a safe "something changed" signal.
import { create } from 'zustand';
import { getSupabase } from '../services/supabaseClient';
import { toUuid } from '../utils/idUtils';
import { loadUnreadCount } from '../services/emailInbox';
import { onBranchChange, useBusinessStore } from './businessStore';

/** Changes come in bursts (a reply updates a conversation twice); count once after them. */
const RELOAD_DELAY_MS = 800;

let channelCleanup: (() => void) | null = null;
let branchHooked = false;
let loadSeq = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

interface State {
  unread: number;
  start: () => void;
  stop: () => void;
  /** Count again now (after opening or answering a conversation). */
  refresh: () => void;
}

export const useEmailInboxStore = create<State>((set) => {
  const load = async () => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;
    const seq = ++loadSeq;
    try {
      const n = await loadUnreadCount(businessId);
      if (seq === loadSeq) set({ unread: Number(n) || 0 });
    } catch {
      // Before the inbox update is on the server, or offline: keep the last count.
    }
  };
  const later = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void load(); }, RELOAD_DELAY_MS);
  };
  const subscribe = () => {
    channelCleanup?.();
    channelCleanup = null;
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;
    const id = toUuid(businessId);
    void load();
    const channel = getSupabase()
      .channel(`nav-email-${id}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'email_threads', filter: `business_id=eq.${id}` }, later)
      .subscribe();
    const onFocus = () => later();
    window.addEventListener('focus', onFocus);
    channelCleanup = () => {
      window.removeEventListener('focus', onFocus);
      void getSupabase().removeChannel(channel);
    };
  };
  return {
    unread: 0,
    start: () => {
      if (channelCleanup) return;
      subscribe();
      if (!branchHooked) {
        branchHooked = true;
        onBranchChange(() => {
          loadSeq++;
          set({ unread: 0 });
          if (channelCleanup) subscribe();
        });
      }
    },
    stop: () => {
      loadSeq++;
      channelCleanup?.();
      channelCleanup = null;
      set({ unread: 0 });
    },
    refresh: () => void load(),
  };
});
