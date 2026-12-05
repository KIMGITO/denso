// src/services/realtimeService.ts
//
// App-wide live updates that no single screen owns: the open shop's notifications, its
// integration settings and the shop record itself.
//
// Before 2026-12-05 these three channels had no filter, so the Realtime server checked every
// notification of every shop on the platform against every signed-in device, and each device
// then reloaded its own notifications. Now each one follows only the open shop, through the
// shared channels in realtimeHub (RingingAlerts reuses the same notifications channel).
import { isSupabaseConfigured } from "./supabaseClient";
import { onBranchChange, useBusinessStore } from "../stores/businessStore";
import { NotificationRepository } from "./notifications/notificationRepository";
import { SupabaseService } from "./supabaseService";
import { closeIdleTables, listenTable } from "./realtimeHub";
import { toUuid } from "../utils/idUtils";

/** Runs a reload; a failed one is logged and the screen keeps what it had. */
async function quietly(reload: () => Promise<unknown>): Promise<void> {
  try { await reload(); } catch (err) { console.error(err); }
}

class RealtimeService {
  private stops: Array<() => void> = [];
  private stopBranchWatch: (() => void) | null = null;

  public initRealtimeSubscriptions(): void {
    if ((globalThis as { IS_TEST?: boolean }).IS_TEST) return;
    if (!isSupabaseConfigured()) return;

    this.follow(useBusinessStore.getState().activeBusinessId);
    if (!this.stopBranchWatch) this.stopBranchWatch = onBranchChange((id) => this.follow(id));
  }

  private follow(businessId: string | null): void {
    this.stopFollowing();
    if (!businessId) return;
    const id = toUuid(businessId);
    this.stops = [
      listenTable("notifications", `business_id=eq.${id}`, () => {
        void quietly(() => NotificationRepository.loadFromSupabase(businessId));
      }),
      listenTable("integration_configurations", `business_id=eq.${id}`, () => {
        void quietly(() => useBusinessStore.getState().fetchAllIntegrationConfigs());
      }),
      listenTable("businesses", `id=eq.${id}`, async () => {
        try {
          const fetched = await SupabaseService.fetchBusinesses();
          if (fetched && fetched.length > 0) useBusinessStore.getState().setBusinesses(fetched);
        } catch (err) {
          console.error(err);
        }
      }),
    ];
  }

  private stopFollowing(): void {
    this.stops.forEach((stop) => stop());
    this.stops = [];
  }

  /** Sign-out: stop following, and close the shared channels nobody listens to any more. */
  public unsubscribeAll(): void {
    this.stopFollowing();
    this.stopBranchWatch?.();
    this.stopBranchWatch = null;
    closeIdleTables();
  }
}

export const realtimeService = new RealtimeService();
export default realtimeService;
