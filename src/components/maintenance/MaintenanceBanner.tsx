// src/components/maintenance/MaintenanceBanner.tsx
// One line above every screen about maintenance (20261231026): planned (can be hidden until the
// last hour), read-only now, a problem being fixed, or "we're back". A closed window (a restore)
// covers the app. Platform admins see a slim line and keep working.
import { useEffect, useState } from "react";
import { Wrench } from "lucide-react";
import { useBusinessStore } from "../../stores/businessStore";
import { useMaintenanceStore } from "../../stores/maintenanceStore";
import { noticeFor, MaintenanceNotice } from "../../utils/maintenance";
import { everyWhileVisible } from "../../utils/visiblePoll";

const HIDDEN_KEY = "denso.maintenance.hidden";
const DB_EVERY_MS = 600_000;
/** The planned-maintenance line can be hidden until the last hour before it starts. */
const LAST_HOUR_MS = 3_600_000;
const CLOUD_EVERY_MS = 60_000;
const CLOCK_EVERY_MS = 30_000;

const TONES: Record<MaintenanceNotice["tone"], string> = {
  upcoming: "bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-300",
  read_only: "bg-amber-500/20 border-amber-500/40 text-amber-900 dark:text-amber-200",
  closed: "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300",
  incident: "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300",
  back: "bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300",
  admin: "bg-sky-500/10 border-sky-500/25 text-sky-700 dark:text-sky-300",
};

function readHidden(): string | null {
  try {
    return localStorage.getItem(HIDDEN_KEY);
  } catch {
    return null;
  }
}

export default function MaintenanceBanner() {
  const businessId = useBusinessStore((s) => s.activeBusinessId);
  const tenantId = useBusinessStore((s) => s.businesses.find((b) => b.id === s.activeBusinessId)?.tenantId ?? null);
  const view = useMaintenanceStore((s) => s.view);
  const admin = useMaintenanceStore((s) => s.admin);
  const [now, setNow] = useState(() => new Date());
  const [hidden, setHidden] = useState<string | null>(readHidden);

  useEffect(() => {
    const store = useMaintenanceStore.getState();
    const fromDb = () => void store.loadFromDb(businessId ?? null);
    fromDb();
    const onFocus = () => fromDb();
    window.addEventListener("focus", onFocus);
    const stopDb = everyWhileVisible(fromDb, DB_EVERY_MS);
    const fromCloud = async () => {
      if (await store.loadFromCloud(tenantId)) fromDb();
    };
    const stopCloud = everyWhileVisible(() => void fromCloud(), CLOUD_EVERY_MS);
    const stopClock = everyWhileVisible(() => setNow(new Date()), CLOCK_EVERY_MS);
    return () => { window.removeEventListener("focus", onFocus); stopDb(); stopCloud(); stopClock(); };
  }, [businessId, tenantId]);

  const notice = noticeFor(view, admin, now, hidden);
  if (!notice) return null;

  if (notice.tone === "closed") {
    return (
      <div role="alertdialog" aria-live="assertive"
        className="fixed inset-0 z-[200] flex items-center justify-center bg-app-bg/95 backdrop-blur-sm px-6">
        <div className="max-w-sm text-center space-y-3">
          <Wrench size={28} className="mx-auto text-amber-500" aria-hidden />
          <h2 className="text-lg font-bold">Under maintenance</h2>
          <p className="text-sm text-app-text-muted">{notice.text}</p>
          <button type="button" onClick={() => void useMaintenanceStore.getState().loadFromDb(businessId ?? null)}
            className="text-sm font-semibold underline">Check again</button>
        </div>
      </div>
    );
  }

  const canHide = notice.tone === "upcoming" && view?.upcoming
    && new Date(view.upcoming.startsAt).getTime() - now.getTime() > LAST_HOUR_MS;
  const hide = () => {
    const key = view?.upcoming?.startsAt ?? null;
    setHidden(key);
    try { if (key) localStorage.setItem(HIDDEN_KEY, key); } catch { /* private window: shows again next time */ }
  };

  return (
    <div role="status" className={`shrink-0 px-4 py-2 text-[11px] font-semibold flex items-center gap-2 border-b ${TONES[notice.tone]}`}>
      <Wrench size={13} className="shrink-0" aria-hidden />
      <span className="flex-1 min-w-0">{notice.text}</span>
      {canHide && (
        <button type="button" onClick={hide} className="shrink-0 underline font-bold">Hide</button>
      )}
    </div>
  );
}
