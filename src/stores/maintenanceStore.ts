// src/stores/maintenanceStore.ts
// The maintenance window that applies to the open branch (20261231026), read from the database and
// from the copy on Cloudflare (which still answers when the database can't be reached).
// MaintenanceBanner keeps it fresh; the offline sales queue reads blocked() before sending.
import { create } from "zustand";
import { getSupabase } from "../services/supabaseClient";
import { fromCloudStatus, fromDbState, MaintenanceView } from "../utils/maintenance";
import { PLATFORM_DOMAIN } from "../utils/tenantHost";

const STATUS_URL = `https://${PLATFORM_DOMAIN}/status.json`;

interface MaintenanceState {
  view: MaintenanceView | null;
  /** Platform admins are never blocked (the Console runs the window). */
  admin: boolean;
  /** When the database last answered. */
  dbAt: number;
  loadFromDb(businessId: string | null): Promise<void>;
  /** Reads the Cloudflare copy. Returns true when it says something the app isn't showing yet. */
  loadFromCloud(tenantId: string | null): Promise<boolean>;
  blocked(): boolean;
}

const same = (a: MaintenanceView | null, b: MaintenanceView | null) =>
  (a?.mode ?? "open") === (b?.mode ?? "open") && (a?.upcoming?.startsAt ?? "") === (b?.upcoming?.startsAt ?? "")
  && (a?.incident ?? "") === (b?.incident ?? "") && (a?.until ?? "") === (b?.until ?? "");

export const useMaintenanceStore = create<MaintenanceState>((set, get) => ({
  view: null,
  admin: false,
  dbAt: 0,

  async loadFromDb(businessId) {
    const { data, error } = await getSupabase().rpc("maintenance_state", { p_business_id: businessId });
    if (error || !data) return;
    set({ view: fromDbState(data as Record<string, unknown>), admin: (data as { admin?: boolean }).admin === true, dbAt: Date.now() });
  },

  async loadFromCloud(tenantId) {
    try {
      const res = await fetch(STATUS_URL, { cache: "no-store" });
      if (!res.ok) return false;
      const body = (await res.json()) as Record<string, unknown>;
      // The default answer (nothing ever sent: the status store isn't set up yet) says nothing.
      if (!body.sent_at) return false;
      const cloud = fromCloudStatus(body, tenantId);
      if (same(cloud, get().view)) return false;
      // The database is the rule: when it answers, it wins. When it doesn't, show the copy.
      set({ view: cloud });
      return true;
    } catch {
      return false;
    }
  },

  blocked() {
    const { view, admin } = get();
    return !admin && !!view && view.mode !== "open";
  },
}));
