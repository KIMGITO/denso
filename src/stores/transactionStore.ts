// src/stores/transactionStore.ts
import { create } from "zustand";
import { Transaction, DebtPayment } from "../types";
import { TransactionRepository } from "../services/repositories";
import { networkService } from "../services/networkService";
import { SupabaseService } from "../services/supabaseService";
import { onBranchChange, useBusinessStore } from "./businessStore";
import { salesOutbox, needsAttention } from "../services/offline/salesOutbox";
import { useInventoryStore } from "./inventoryStore";

// A sale line shows the product's name and unit as they are now, so a rename or unit change
// shows in Sales Log and reports at once (the server load does the same through its products
// join). The price and cost charged stay as sold.
const withCurrentProducts = (txs: Transaction[]): Transaction[] => {
  const prods = new Map(useInventoryStore.getState().products.map((p) => [p.id, p]));
  if (prods.size === 0) return txs;
  return txs.map((tx) => {
    let changed = false;
    const items = (tx.items || []).map((it) => {
      const p = prods.get(it.product?.id);
      if (!p || (p.name === it.product.name && (p.unit || it.product.unit) === it.product.unit)) return it;
      changed = true;
      return { ...it, product: { ...it.product, name: p.name, unit: p.unit || it.product.unit } };
    });
    return changed ? { ...tx, items } : tx;
  });
};

interface TransactionState {
  transactions: Transaction[];
  /** Sales saved on this device while offline, not yet on the server (all businesses). */
  offlineSales: Transaction[];
  /** Sends offline sales to the server now (also runs when the connection returns). */
  syncOfflineSales: () => Promise<void>;
  debtPayments: DebtPayment[];
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  toggleNetwork: () => void;
  addTransaction: (tx: Transaction) => Promise<Transaction>;
  syncWithServer: () => Promise<void>;
  loadTransactionsFromServer: () => Promise<void>;
}

export const useTransactionStore = create<TransactionState>((set, get) => {
  let unsub: (() => void) | null = null;
  let unsubDebt: (() => void) | null = null;

  const setupSubscription = (businessId: string) => {
    if (unsub) unsub();
    if (unsubDebt) unsubDebt();

    if (!businessId) {
      set({ transactions: [], debtPayments: [] });
      return;
    }

    unsub = TransactionRepository.subscribe((txs) => {
      set({ transactions: withCurrentProducts(txs) });
    });

    unsubDebt = SupabaseService.subscribeBusinessDebtPayments(businessId, (payments) => {
      set({ debtPayments: payments });
    });
  };

  // Listen to business transitions dynamically after all modules load to avoid circular init issues
  setTimeout(() => {
    // New branch: drop the old branch's sales at once, then load this one's.
    onBranchChange((id) => {
      set({ transactions: [], debtPayments: [] });
      setupSubscription(id);
    });
    setupSubscription(useBusinessStore.getState().activeBusinessId);
    // A product renamed or its unit changed: the sales already loaded follow it.
    useInventoryStore.subscribe((st, prev) => {
      if (st.products !== prev.products) set({ transactions: withCurrentProducts(get().transactions) });
    });
  }, 0);

  // Subscribe to networkService for dynamic online/offline detection.
  // Coming back online sends any sales that were saved while offline.
  networkService.subscribe((isOnline) => {
    const wasOnline = get()?.isOnline;
    set({ isOnline });
    if (isOnline && wasOnline === false) void get().syncOfflineSales();
  });

  // Offline sales show in the sales lists until they reach the server
  salesOutbox.subscribe((queue) => set({ offlineSales: queue.map((q) => q.tx) }));

  // Sales left from an earlier session (app closed while offline) go out on start
  setTimeout(() => {
    if (networkService.isOnline() && salesOutbox.count() > 0) void get().syncOfflineSales();
  }, 3000);

  return {
    transactions: [],
    offlineSales: salesOutbox.list().map((q) => q.tx),
    debtPayments: [],

    syncOfflineSales: async () => {
      if (salesOutbox.count() === 0 || !networkService.isOnline()) return;
      const result = await salesOutbox.flush();

      // Imported here to keep the stores free of import cycles
      const [{ useNotificationStore }, { kraService }] = await Promise.all([
        import("./notificationStore"),
        import("../services/kra/kraService"),
      ]);
      const refused = salesOutbox.list().filter(needsAttention).length;
      if (refused > 0) {
        // Never silent: the money was taken, the server would not keep the sale.
        useNotificationStore.getState().showToast(
          refused === 1 ? "1 offline sale needs attention" : `${refused} offline sales need attention`,
          'Server refused it. Open the red bar.',
          undefined,
          "error",
        );
      }
      if (result.synced.length === 0) return;

      // M-Pesa / Airtel money is counted with the sale, but proven only by the provider's record.
      let unconfirmed = 0;
      const mobile = result.synced.filter(({ queued, saved }) =>
        saved?.id && (queued.paymentMethod === "M-Pesa" || queued.paymentMethod === "Airtel Money"));
      const biz = mobile[0]?.queued.businessId;
      if (biz) {
        try {
          const status = await SupabaseService.salePaymentStatus(biz, mobile.filter((m) => m.queued.businessId === biz).map((m) => m.saved.id));
          unconfirmed = Object.values(status).filter((s) => s.status === "awaiting_confirmation" || s.status === "partly_confirmed").length;
        } catch { /* only the message is less specific */ }
      }
      const n = result.synced.length;
      const parts = [
        result.remaining > 0 ? `${result.remaining} still waiting.` : "Everything is up to date.",
        unconfirmed > 0 ? `${unconfirmed} mobile payment${unconfirmed === 1 ? " is" : "s are"} unconfirmed: see Reconcile.` : "",
      ];
      useNotificationStore.getState().showToast(
        n === 1 ? "Offline sale synced" : `${n} offline sales synced`,
        parts.filter(Boolean).join(" "),
        undefined,
        unconfirmed > 0 ? "info" : "success",
      );
      // KRA signing needs the server copy, so it happens now rather than at the till
      for (const { queued, saved } of result.synced) {
        const businessId = queued.businessId;
        if (businessId && saved?.id) void kraService.reportSaleIfConnected(businessId, saved.id);
      }
      await get().loadTransactionsFromServer().catch(() => {});
    },

    isOnline: networkService.isOnline(),
    isSyncing: false,
    lastSyncedAt: new Date().toISOString(),

    addTransaction: async (tx) => {
      // Direct call to TransactionRepository (which writes securely to live Supabase)
      return TransactionRepository.add(tx);
    },

    toggleNetwork: () => {
      // Explicit simulator toggle intended purely for sandbox/debug environment overrides
      networkService.toggleNetwork();
    },

    syncWithServer: async () => {
      await get().loadTransactionsFromServer();
    },

    // Reloads the branch's sales list (the newest 1,000, what the screens show). It used to
    // download every sale with its lines, up to 50,000, and then throw the result away.
    loadTransactionsFromServer: async () => {
      const businessId = useBusinessStore.getState().activeBusinessId;
      if (businessId && businessId !== "biz-1") {
        set({ isSyncing: true });
        try {
          await TransactionRepository.reload();
          set({ lastSyncedAt: new Date().toISOString() });
        } finally {
          set({ isSyncing: false });
        }
      }
    },
  };
});