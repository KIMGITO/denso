// One notification, opened: a sheet whose text scrolls while its actions stay in reach at the
// bottom. Long messages and reports never push the buttons off the screen.
import { motion } from "motion/react";
import { Archive, ArchiveRestore, ArrowRight, BellRing, CalendarClock, Check, Mail, Trash2, X } from "lucide-react";
import type { ReactNode } from "react";
import { useOverlay } from "../../hooks/useOverlay";
import type { AppNotification } from "../../types";
import type { AskSupplierTarget } from "../buying/AskSupplierSheet";
import MarkdownBlock from "./MarkdownBlock";

const LOW_STOCK_TYPES = new Set(["Stock Almost Finished", "Out Of Stock"]);

/** The extra details stored with a notification; {} when there are none. */
export function notificationPayload(n: AppNotification): Record<string, any> {
  if (!n.payload) return {};
  try {
    return (typeof n.payload === "string" ? JSON.parse(n.payload) : n.payload) || {};
  } catch {
    return {}; // plain text payload
  }
}

function labelForTarget(target: string): string {
  switch (target) {
    case "inventory": return "product";
    case "sales": return "transaction";
    case "delivery": return "delivery";
    case "customer_debt": return "customer";
    case "ai_insight": return "insight";
    case "dashboard": return "schedule";
    case "online-store": return "online store";
    case "deliveries": return "deliveries";
    case "money": return "payments";
    case "stock-transfers": return "transfers";
    default: return "details";
  }
}

const mainButton = "w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-semibold transition cursor-pointer";
const sideButton = "flex flex-col items-center gap-0.5 py-2 rounded-xl text-xs font-medium hover:bg-app-bg transition cursor-pointer";

export default function NotificationDetail({ notif, icon, reducedMotion, onClose, onToggleRead, onArchive, onDelete, onAskSupplier }: {
  notif: AppNotification;
  icon: ReactNode;
  reducedMotion: boolean;
  onClose: () => void;
  onToggleRead: () => void;
  onArchive: () => void;
  onDelete: () => void;
  /** Low-stock alerts for a product with a supplier. Missing without permission. */
  onAskSupplier?: (t: Omit<AskSupplierTarget, "businessId">) => void;
}) {
  useOverlay(true, onClose, "bottom-sheet");
  const payload = notificationPayload(notif);
  const askSupplier = onAskSupplier && LOW_STOCK_TYPES.has(notif.type as string) && payload.productId
    ? () => onAskSupplier({
        productId: String(payload.productId),
        productName: String(payload.productName || ""),
        unit: payload.unit ?? null,
        supplierId: payload.supplierId ? String(payload.supplierId) : null,
        supplierName: payload.supplierName ?? null,
        suggestedQty: payload.suggestedQty != null ? Number(payload.suggestedQty) : null,
        supplierInApp: typeof payload.supplierInApp === "boolean" ? payload.supplierInApp : null,
      })
    : null;
  const target = notif.action_target && notif.action_target !== "none" ? notif.action_target : null;
  const received = new Date(notif.created_at || notif.sent_at || Date.now())
    .toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 flex items-end justify-center bg-black/40 backdrop-blur-[2px] md:items-center md:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.18 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notification-detail-title"
        className="bg-app-card text-app-text rounded-t-3xl md:rounded-3xl shadow-2xl w-full max-w-lg max-h-[85dvh] flex flex-col pb-[var(--inset-bottom)] md:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-app-border mx-auto mt-2.5 md:hidden" />
        <div className="shrink-0 px-5 pt-3 pb-3 border-b border-app-border/60 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">{icon}</div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium truncate">{notif.type}</p>
            <p className="text-xs text-app-text-muted">{received}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-full bg-app-bg flex items-center justify-center shrink-0 cursor-pointer">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 space-y-3 [overflow-wrap:anywhere]">
          <h3 id="notification-detail-title" className="text-base font-semibold leading-snug">{notif.title}</h3>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{notif.message}</p>

          {payload.reportText && (
            <div className="bg-app-bg ring-1 ring-app-border rounded-2xl p-3.5">
              <div className="text-xs font-semibold mb-2 flex items-center justify-between gap-2 border-b border-app-border pb-2">
                <span className="min-w-0 truncate">{payload.reportTitle ? String(payload.reportTitle) : "Shift summary"}</span>
                {payload.employeeName && <span className="text-app-text-muted font-normal shrink-0">{payload.employeeName}</span>}
              </div>
              <MarkdownBlock text={String(payload.reportText)} />
            </div>
          )}

          {payload.customMessage && !payload.reportText && (
            <div className="bg-app-bg rounded-xl p-3">
              <div className="text-[11px] font-semibold text-app-text-muted mb-0.5">Note</div>
              <div className="text-[13px] leading-relaxed whitespace-pre-wrap">{payload.customMessage}</div>
            </div>
          )}

          {payload.shift_date && (
            <div className="inline-flex items-center gap-2 text-[13px] bg-app-bg rounded-xl px-3 py-2">
              <CalendarClock size={14} className="text-violet-500" />
              <span>{payload.shift_date}</span>
              {payload.start_time && <span className="text-app-text-muted">at {payload.start_time}</span>}
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-app-border/60 px-4 pt-3 pb-3 space-y-2">
          {askSupplier && (
            <button type="button" onClick={askSupplier} className={mainButton}>
              <BellRing size={15} />
              <span className="truncate">{payload.supplierName ? `Ask ${payload.supplierName} to deliver` : "Ask a supplier to deliver"}</span>
            </button>
          )}
          {target && (
            <button
              type="button"
              onClick={() => {
                onClose();
                window.dispatchEvent(new CustomEvent("navigate-tab", { detail: { tab: target } }));
              }}
              className={askSupplier ? `${mainButton} !bg-app-bg !text-app-text ring-1 ring-app-border` : mainButton}
            >
              Open {labelForTarget(target)}
              <ArrowRight size={15} />
            </button>
          )}
          <div className="grid grid-cols-3 gap-1">
            <button type="button" onClick={onArchive} className={sideButton}>
              {notif.archived_at ? <ArchiveRestore size={18} /> : <Archive size={18} />}
              {notif.archived_at ? "Restore" : "Archive"}
            </button>
            <button type="button" onClick={onToggleRead} className={sideButton}>
              {notif.read_at ? <Mail size={18} /> : <Check size={18} />}
              {notif.read_at ? "Mark unread" : "Mark read"}
            </button>
            <button type="button" onClick={onDelete} className={`${sideButton} text-red-600 dark:text-red-400 hover:!bg-red-500/10`}>
              <Trash2 size={18} />
              Delete
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
