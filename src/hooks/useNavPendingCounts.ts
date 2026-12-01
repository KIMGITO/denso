// One place that says how much work is waiting on each screen, for the side menu and the
// phone bar. Each count comes from a store that already stays live (realtime or local
// change events); nothing here invents counts or changes any record.
//
//   pos                held carts at this branch (POS Hold), cleared by resuming or discarding
//   sales              sales made offline at this branch, waiting to reach the server
//   unclaimed-payments till payments still to sort out (realtime, unclaimedPaymentsStore)
//   stock-transfers    stock to receive + requests asked of this branch (realtime)
//   notifications      unread notifications; opening one marks it read (existing rule)
//   email              open email conversations with mail I haven't opened, in my mailboxes (realtime)
import { useEffect, useMemo, useState } from 'react';
import { useCartStore } from '../stores/cartStore';
import { useUnclaimedPaymentsStore } from '../stores/unclaimedPaymentsStore';
import { useTransferPendingStore } from '../stores/transferPendingStore';
import { useEmailInboxStore } from '../stores/emailInboxStore';
import { hasRolePermission } from '../utils/permissions';
import { useBusinessStore } from '../stores/businessStore';
import { salesOutbox, type QueuedSale } from '../services/offline/salesOutbox';
import { canOpenScreen } from '../utils/screens';
import { toUuid } from '../utils/idUtils';

export type NavPendingCounts = Readonly<Record<string, number>>;

function outboxForBranch(queue: QueuedSale[], branchId: string): number {
  if (!branchId) return 0;
  const id = toUuid(branchId);
  return queue.filter((q) => !q.tx.businessId || toUuid(q.tx.businessId) === id).length;
}

export function useNavPendingCounts(role: string | undefined, unreadNotifications = 0): NavPendingCounts {
  const branchId = useBusinessStore((s) => s.activeBusinessId);
  const held = useCartStore((s) => s.held.length);
  const unclaimed = useUnclaimedPaymentsStore((s) => s.unclaimedCount);
  const transfers = useTransferPendingStore((s) => s.pendingCount);
  const emailUnread = useEmailInboxStore((s) => s.unread);
  const [queue, setQueue] = useState<QueuedSale[]>([]);

  useEffect(() => salesOutbox.subscribe((q) => setQueue([...q])), []);

  const canTransfers = !!role && canOpenScreen(role, 'stock-transfers');
  const canUnclaimed = !!role && canOpenScreen(role, 'unclaimed-payments');
  useEffect(() => {
    if (canTransfers) useTransferPendingStore.getState().start();
    else useTransferPendingStore.getState().stop();
  }, [canTransfers]);
  useEffect(() => {
    if (canUnclaimed) useUnclaimedPaymentsStore.getState().start();
  }, [canUnclaimed]);
  const canInbox = !!role && (hasRolePermission(role, 'email.inbox') || hasRolePermission(role, 'business.update'));
  useEffect(() => {
    if (canInbox) useEmailInboxStore.getState().start();
    else useEmailInboxStore.getState().stop();
  }, [canInbox]);

  return useMemo(
    () => ({
      pos: held,
      sales: outboxForBranch(queue, branchId),
      'unclaimed-payments': canUnclaimed ? unclaimed : 0,
      'stock-transfers': canTransfers ? transfers : 0,
      notifications: unreadNotifications,
      email: canInbox ? emailUnread : 0,
    }),
    [held, queue, branchId, canUnclaimed, unclaimed, canTransfers, transfers, unreadNotifications, canInbox, emailUnread],
  );
}
