// src/features/PermissionsView.tsx
// Streams Single-Open Accordions, System Uniform Toasts, and Bulletproof Owner/Admin Protections

import { useState, useEffect, useRef } from "react";
import { getDynamicRoles, saveDynamicRoles, planPermissions, PermissionCode, SYSTEM_ROLES, SUPPLIER_PORTAL_CATEGORY } from "../utils/permissions";
import { usePlan } from "../stores/planStore";
import { ToggleLeft, ToggleRight, RefreshCw, Lock, X, ShieldAlert, CheckSquare, ChevronDown, ChevronUp } from "lucide-react";
import { Tabs } from "../components/TabOptions";
import { SearchInput } from "../components/shared/Input";
import { useNotificationStore } from "../stores/notificationStore";
import { useAuthStore } from "../stores/authStore";
import { FormSheet, dangerBtn, primaryBtn, secondaryBtn } from "../components/shared/FormSheet";

/** A change to a whole role waits for a yes (one tap once left the Kaykays Cashier with no POS). */
type BulkAsk = { title: string; detail: string; confirmLabel: string; danger?: boolean; run: () => void; done: string };
const UNDO_MS = 15_000;

export default function PermissionsView() {
  const showToast = useNotificationStore((s) => s.showToast);
  const [selectedRole, setSelectedRole] = useState("Cashier");
  const dbPermissions = useAuthStore(state => state.dbPermissions);
  const [editedPermissions, setEditedPermissions] = useState<PermissionCode[]>([]);

  // Single string key state to keep only ONE accordion open at a time
  const [activeOpenCategory, setActiveOpenCategory] = useState<string>("Business & Settings");
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedPerm, setHighlightedPerm] = useState<string | null>(null);

  // The Owner always has everything. Only the Owner changes Admin (fn_can_edit_role_permissions).
  const myRole = useAuthStore(state => state.currentEmployee?.role);
  const isAdminRole = selectedRole === "Admin" || selectedRole === "Administrator";
  const isRootRole = selectedRole === "Owner" || (isAdminRole && myRole !== "Owner");
  const isOwnRole = myRole !== "Owner" && selectedRole === myRole;
  const blocked = () => {
    if (isRootRole) {
      showToast("Can't change this role", selectedRole === "Owner" ? "The Owner always has everything." : "Only the Owner can change Admin.", undefined, "error" as any);
      return true;
    }
    if (isOwnRole) {
      showToast("Can't change your own role", 'Ask the admin to change your role.', undefined, "error" as any);
      return true;
    }
    return false;
  };
  // Suppliers have their own short list (what they see when they sign in); staff roles never get it.
  // Only what the plan includes; locked modules keep their saved ticks, unseen.
  usePlan();
  const pool = planPermissions().filter((p) => (selectedRole === "Supplier") === (p.category === SUPPLIER_PORTAL_CATEGORY));
  useEffect(() => {
    if (selectedRole === "Supplier") setActiveOpenCategory(SUPPLIER_PORTAL_CATEGORY);
  }, [selectedRole]);

  // Every change saves by itself, shortly after the last tap; a role switch saves what is waiting first.
  const pending = useRef<{ role: string; perms: PermissionCode[] } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saving, setSaving] = useState(false);
  const flush = async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const job = pending.current;
    if (!job) return;
    setSaving(true);
    const ok = await useAuthStore.getState().saveRolePermissions(job.role, job.perms);
    if (pending.current === job) pending.current = null;
    setSaving(false);
    if (ok) {
      const currentRoles = getDynamicRoles();
      saveDynamicRoles({ ...currentRoles, [job.role]: { name: job.role, description: SYSTEM_ROLES[job.role]?.description || "", permissions: job.perms } });
    }
  };
  const apply = (next: PermissionCode[]) => {
    setEditedPermissions(next);
    pending.current = { role: selectedRole, perms: next };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, 500);
  };
  useEffect(() => () => { void flush(); }, []); // leaving the screen keeps the last change

  useEffect(() => {
    if (pending.current?.role === selectedRole) return; // a newer change is on its way
    const roleDbPerms = dbPermissions
      .filter(p => p.role === selectedRole && p.granted)
      .map(p => p.permission as PermissionCode);
    
    const hasDbRecords = dbPermissions.some(p => p.role === selectedRole);
    if (hasDbRecords) {
      setEditedPermissions(roleDbPerms);
    } else {
      const defaultPerms = SYSTEM_ROLES[selectedRole]?.permissions || [];
      setEditedPermissions(defaultPerms);
    }
  }, [selectedRole, dbPermissions]);

  useEffect(() => {
    const handleGlobalTrigger = () => {
      const target = localStorage.getItem("kkm_perm_search_target");
      if (target) {
        setSearchQuery(target);
        setHighlightedPerm(target);
        
        const found = pool.find(p => p.code === target);
        if (found) {
          setActiveOpenCategory(found.category);
        }

        setTimeout(() => {
          const el = document.getElementById(`perm-code-${target}`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }, 400);

        setTimeout(() => {
          setHighlightedPerm(null);
          localStorage.removeItem("kkm_perm_search_target");
        }, 5000);
      }
    };

    window.addEventListener("kkm_perm_search_trigger", handleGlobalTrigger);
    handleGlobalTrigger();

    return () => {
      window.removeEventListener("kkm_perm_search_trigger", handleGlobalTrigger);
    };
  }, []);

  const handleTogglePermission = (code: PermissionCode) => {
    if (blocked()) return;
    apply(editedPermissions.includes(code) ? editedPermissions.filter(p => p !== code) : [...editedPermissions, code]);
  };

  const [ask, setAsk] = useState<BulkAsk | null>(null);
  const [undo, setUndo] = useState<{ role: string; prev: PermissionCode[]; text: string } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [undo]);

  const onNow = editedPermissions.filter((code) => pool.some((p) => p.code === code)).length;
  const countText = (after: number) => `${onNow} of ${pool.length} on now, ${after} after.`;
  const askBulk = (next: PermissionCode[], a: Omit<BulkAsk, "run" | "detail"> & { detail: string }, run?: () => void) => {
    if (blocked()) return;
    setAsk({ ...a, detail: `${a.detail} ${countText(next.filter((code) => pool.some((p) => p.code === code)).length)}`, run: run ?? (() => apply(next)) });
  };
  const confirmBulk = () => {
    if (!ask) return;
    const prev = editedPermissions;
    ask.run();
    setUndo({ role: selectedRole, prev, text: ask.done });
    setAsk(null);
  };
  const undoBulk = () => {
    if (!undo || undo.role !== selectedRole) return setUndo(null);
    apply(undo.prev);
    setUndo(null);
    showToast("Change undone", `${undo.role} has the permissions it had before.`, undefined, "success");
  };

  const handleGrantAll = () => askBulk(pool.map(p => p.code), {
    title: `${selectedRole}: turn on every permission?`,
    detail: "Every action turns on, including refunds, deleting records and settings.",
    confirmLabel: "Allow all", done: `${selectedRole}: every permission on.`,
  });

  const handleRevokeAll = () => askBulk([], {
    title: `${selectedRole}: remove every permission?`,
    detail: "People with this role can sign in but can't see or do anything, selling included, until you allow something again.",
    confirmLabel: "Remove all", danger: true, done: `${selectedRole}: every permission removed.`,
  });

  const handleGrantViewOnly = () => askBulk(
    pool.filter(p => p.code.endsWith(".view") || p.code.includes("view_all") || p.code === "ai.use").map(p => p.code), {
    title: `${selectedRole}: turn on only the see-only permissions?`,
    detail: "Selling, payments and every other action turn off.",
    confirmLabel: "View only", danger: true, done: `${selectedRole}: see-only permissions.`,
  });

  const handleToggleModule = (category: string) => {
    if (blocked()) return;
    const modulePerms = pool.filter(p => p.category === category).map(p => p.code);
    const hasAll = modulePerms.every(p => editedPermissions.includes(p));

    apply(hasAll
      ? editedPermissions.filter(p => !modulePerms.includes(p))
      : [...editedPermissions, ...modulePerms.filter(p => !editedPermissions.includes(p))]);
  };

  /** Switch at once; a change still waiting is saved for the role it was made on. */
  const handleRoleSwitch = (nextRole: string) => {
    void flush();
    setUndo(null);
    setSelectedRole(nextRole);
  };

  const handleReset = () => askBulk(SYSTEM_ROLES[selectedRole]?.permissions || [], {
    title: `${selectedRole}: go back to the standard permissions?`,
    detail: `Every change made to this role is replaced by the standard set for a ${selectedRole}.`,
    confirmLabel: "Use standard", done: `${selectedRole}: standard permissions.`,
  }, resetToStandard);

  const resetToStandard = () => {
    if (isAdminRole) {
      // Admin's standard is everything: remove the saved ticks.
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      pending.current = null;
      setEditedPermissions(SYSTEM_ROLES[selectedRole]?.permissions || []);
      void useAuthStore.getState().clearRolePermissions(selectedRole);
      return;
    }
    apply(SYSTEM_ROLES[selectedRole]?.permissions || []);
  };

  const categories = Array.from(new Set(pool.map(p => p.category)));

  const filteredPermissions = pool.filter(p => {
    if (!searchQuery.trim()) return true;
    const term = searchQuery.toLowerCase();
    return p.code.toLowerCase().includes(term) || p.description.toLowerCase().includes(term);
  });

  return (
    <div id="permissions-panel" className="h-full overflow-y-auto p-4 pb-nav space-y-5 bg-app-bg text-app-text font-sans">
      
      {/* Role Picker Dashboard Grid */}
      <div className="bg-app-card border border-app-border rounded-2xl p-4 space-y-3 shadow-xs">
        <span className="text-[11px] text-app-text-muted font-bold block">
          Role <span className="font-normal">(changes save by themselves)</span>
        </span>
        <div className="mt-3 overflow-x-auto">
          <Tabs<string>
            tabs={Object.keys(SYSTEM_ROLES).map((roleName) => ({ id: roleName, label: roleName }))}
            activeTab={selectedRole}
            onChange={handleRoleSwitch}
            className="w-max"
            variant="pills"
          />
        </div>

        <div className="p-3 bg-app-bg border border-app-border/45 rounded-xl text-[10px] leading-relaxed text-app-text-muted flex gap-2 items-start">
          <Lock size={12} className="text-amber-500 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-app-text">{selectedRole} description:</span>{" "}
            {SYSTEM_ROLES[selectedRole]?.description}
            {isRootRole && (
              <span className="text-amber-500 block font-semibold mt-1 ">
                {selectedRole === "Owner" ? "Always has everything." : "Only the Owner can change Admin."}
              </span>
            )}
            {isOwnRole && (
              <span className="text-amber-500 block font-semibold mt-1 ">
                Your own role. Ask the Owner to change it.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Search and Bulk Selection Bar */}
      <div className="bg-app-card border border-app-border rounded-2xl p-4 flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="w-full md:max-w-xs">
          <SearchInput
            size="sm"
            placeholder="Search permissions"
            value={searchQuery}
            onChange={(val) => {
              setSearchQuery(val);
              if (!val) setHighlightedPerm(null);
              if (val.trim()) {
                const term = val.toLowerCase();
                const matched = pool.find(p => p.code.toLowerCase().includes(term) || p.description.toLowerCase().includes(term));
                if (matched) setActiveOpenCategory(matched.category);
              }
            }}
          />
        </div>

        <div className="flex gap-2 w-full md:w-auto shrink-0 overflow-x-auto pb-1 md:pb-0">
          <button onClick={handleGrantAll} disabled={isRootRole || isOwnRole} className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/60 text-[11px] font-bold rounded-lg transition flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed">
            <CheckSquare size={10} /><span>Allow all</span>
          </button>
          <button onClick={handleGrantViewOnly} disabled={isRootRole || isOwnRole} className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/60 text-[11px] font-bold rounded-lg transition flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed">
            <ShieldAlert size={10} /><span>View Only</span>
          </button>
          <button onClick={handleRevokeAll} disabled={isRootRole || isOwnRole} className="px-2.5 py-1.5 bg-red-500/5 hover:bg-red-500/10 text-red-400 border border-red-500/15 text-[11px] font-bold rounded-lg transition flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed">
            <X size={10} /><span>Remove all</span>
          </button>
          <button onClick={handleReset} disabled={isRootRole || isOwnRole} className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/60 text-[11px] font-bold rounded-lg transition flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed">
            <RefreshCw size={10} /><span>Use standard</span>
          </button>
          <span className="self-center text-[11px] text-app-text-muted whitespace-nowrap">{saving ? "Saving..." : ""}</span>
        </div>
      </div>

      {undo && undo.role === selectedRole && (
        <div role="status" className="flex items-center justify-between gap-3 px-3 py-2 bg-app-card border border-app-border rounded-xl text-sm">
          <span className="min-w-0 truncate">{undo.text}</span>
          <button type="button" onClick={undoBulk} className="shrink-0 px-3 min-h-9 rounded-lg font-bold text-amber-600 dark:text-amber-400 hover:bg-app-bg cursor-pointer whitespace-nowrap">Undo</button>
        </div>
      )}

      {ask && (
        <FormSheet
          title={ask.title}
          onClose={() => setAsk(null)}
          footer={
            <div className="flex w-full gap-2">
              <button type="button" onClick={() => setAsk(null)} className={`${secondaryBtn} flex-1 h-11`}>Cancel</button>
              <button type="button" onClick={confirmBulk} className={`${ask.danger ? dangerBtn : primaryBtn} flex-1 h-11`}>{ask.confirmLabel}</button>
            </div>
          }
        >
          <p className="text-sm text-app-text-muted leading-relaxed">{ask.detail}</p>
        </FormSheet>
      )}

      {/* Permissions Accordions */}
      <div className="space-y-3.5">
        {categories.map((category) => {
          const categoryPerms = filteredPermissions.filter(p => p.category === category);
          const totalInCat = pool.filter(p => p.category === category).length;
          
          if (categoryPerms.length === 0) return null;

          const isExpanded = activeOpenCategory === category || searchQuery.trim().length > 0;
          const rolePerms = selectedRole === "Owner" ? pool.map(p => p.code) : editedPermissions;
          const matchedInRole = selectedRole === "Owner" ? totalInCat : pool.filter(p => p.category === category && rolePerms.includes(p.code)).length;
          const hasAllInModule = selectedRole === "Owner" ? true : pool.filter(p => p.category === category).map(p => p.code).every(p => rolePerms.includes(p));

          return (
            <div key={category} className="bg-app-card border border-app-border rounded-2xl flex flex-col shadow-xs overflow-hidden">
              
              <div 
                className="p-3.5 flex items-center justify-between gap-3 border-b border-app-border/30 bg-app-card/60 cursor-pointer hover:bg-app-card select-none"
                onClick={() => setActiveOpenCategory(isExpanded ? "" : category)}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-1 h-3.5 bg-amber-500 rounded-sm shrink-0" />
                  <h3 className="text-xs font-bold text-app-text font-display truncate">{category}</h3>
                  <span className="shrink-0 rounded-full px-1.5 text-[10px] font-semibold leading-4 tabular-nums bg-amber-500/15 text-amber-700 dark:text-amber-400">{matchedInRole} / {totalInCat}</span>
                </div>
                
                <div className="flex items-center gap-3 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => handleToggleModule(category)} disabled={isRootRole || isOwnRole} className={`whitespace-nowrap px-2 py-0.5 rounded text-[11px] font-semibold border disabled:opacity-40 disabled:cursor-not-allowed ${hasAllInModule ? "bg-amber-500/10 text-amber-500 border-amber-500/20" : "bg-app-bg text-app-text-muted border-app-border"}`}>
                    {hasAllInModule ? "Remove all" : "Allow all"}
                  </button>
                  <span className="text-[10px] text-app-text-muted">{isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={12} />}</span>
                </div>
              </div>

              {isExpanded && (
                <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 gap-2 bg-app-bg/25 animate-fadeIn">
                  {categoryPerms.map((perm) => {
                    const isEnabled = selectedRole === "Owner" ? true : rolePerms.includes(perm.code);
                    const isHighlighted = highlightedPerm === perm.code || (searchQuery && perm.code.toLowerCase().includes(searchQuery.toLowerCase()));

                    return (
                      <div
                        key={perm.code}
                        id={`perm-code-${perm.code}`}
                        onClick={() => handleTogglePermission(perm.code)}
                        className={`flex items-center justify-between p-2.5 bg-app-card border rounded-xl transition select-none ${
                          isRootRole ? "cursor-not-allowed opacity-85 bg-slate-100/5" : "cursor-pointer"
                        } ${
                          isHighlighted 
                            ? "border-amber-500 bg-amber-500/10 ring-1 ring-amber-500 shadow" 
                            : "border-app-border/40 hover:border-app-border/80"
                        }`}
                      >
                        <div className="flex-1 pr-3">
                          <p className={`text-xs leading-normal font-medium ${isHighlighted ? "text-amber-600 dark:text-amber-400" : "text-app-text"}`}>{perm.description}</p>
                        </div>
                        <button className="shrink-0 text-app-text-muted transition-colors" disabled={isRootRole || isOwnRole}>
                          {isRootRole ? (
                            <Lock size={16} className="text-amber-500/70 mr-1" />
                          ) : isEnabled ? (
                            <ToggleRight size={22} className="text-amber-500" />
                          ) : (
                            <ToggleLeft size={22} />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

    </div>
  );
}