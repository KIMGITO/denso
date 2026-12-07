// src/features/home/AiAdvisory.tsx
// The business advisor on Home, under the assistant's name (VITE_AI_NAME, "Kim"). Since
// 2026-12-03 it is a floating button that opens a panel, hidden by default, so the dashboard
// keeps its space (it used to be the first card on the page).
// The bi-analyze function reads the books (profit, cash, who owes, bills due, VAT, stock) and
// the rest of the app (sales per worker, shifts, deliveries, website orders, feedback,
// unmatched mobile money), works out the scorecard in code, and has the AI explain it:
// strengths, weak spots, what to do this week and why.
// It reads the figures when the panel is first opened and keeps the answer for a few hours per
// period, so the business isn't charged for every visit.
// The `metrics` keys are the ones that function reads; keep them as they are.

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePlan, useModule } from "../../stores/planStore";
import { ArrowRight, CheckCircle, Square, Lightbulb, RefreshCw, TrendingUp, TrendingDown, Lock, X } from "lucide-react";
import { SupabaseService } from "../../services/supabaseService";
import { useUiStore } from "../../stores/uiStore";
import { canOpenScreen } from "../../utils/screens";
import { hasRolePermission } from "../../utils/permissions";
import { useAuthStore } from "../../stores/authStore";
import { formatMoney } from "../../utils/money";
import { TextInput } from "../../components/shared/Input";
import { FloatingButton } from "../../components/shared/FloatingButton";
import SheetLayer from "../../components/shared/SheetLayer";
import { useOverlay } from "../../hooks/useOverlay";

import { Loader } from '@/src/components/shared/Loader';
export interface AdviceAction { title: string; why: string; screen: string; amount: number }
export interface AdvicePoint { title: string; why: string }
export interface Advice {
  headline: string;
  health: "good" | "watch" | "act";
  healthReason: string;
  answer?: string;
  strengths?: AdvicePoint[];
  weaknesses?: AdvicePoint[];
  whatHappened: string[];
  cash: string;
  actions: AdviceAction[];
  watchOuts: string[];
  scorecard: { label: string; value: string; note?: string; tone?: "good" | "bad" }[];
  /** False when the role can't see the books; the advice used sales figures only. */
  fromBooks?: boolean;
}

const HEALTH = {
  good: { label: "On track", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  watch: { label: "Keep an eye", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  act: { label: "Act this week", cls: "bg-red-500/15 text-red-700 dark:text-red-300" },
};

/** Advice is kept this long per business and period before it is read again. */
// Kept until the day or period changes or someone taps reload (the figures rarely change faster).
const KEEP_HOURS = 24;
/** A summary from local figures (advisor unreachable) is kept briefly, so Home doesn't retry on every visit. */
const KEEP_OFFLINE_MS = 30 * 60_000;
const MS_PER_HOUR = 3_600_000;
const KEEP_MS = KEEP_HOURS * MS_PER_HOUR;
/** Wait for the period to settle (tapping through periods) before asking. */
const SETTLE_MS = 1500;

type Screen = Parameters<ReturnType<typeof useUiStore.getState>["setActiveTab"]>[0];
const openScreen = (screen: string): void => useUiStore.getState().setActiveTab(screen as Screen);

const TONE_CLASS: Record<string, string> = {
  bad: "text-red-600 dark:text-red-400",
  good: "text-emerald-700 dark:text-emerald-400",
};

const AI_NAME: string = import.meta.env?.VITE_AI_NAME || "Kim";

type AiAdvisoryProps = {
  businessId: string | null;
  metrics: Record<string, unknown>;
  /** The period on screen, as YYYY-MM-DD in Nairobi. */
  period: { start: string; end: string };
  fallback: () => Advice;
  /** True once Home's figures have loaded, so the advice isn't built from empty numbers. */
  ready: boolean;
};

const cacheKey = (businessId: string, p: { start: string; end: string }) => `advisor:${businessId}:${p.start}:${p.end}`;

function readCache(key: string): { at: number; advice: Advice; offline?: boolean } | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    const age = Date.now() - Number(saved?.at);
    return saved?.advice?.headline && age < (saved.offline ? KEEP_OFFLINE_MS : KEEP_MS) ? saved : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, advice: Advice, offline = false): void {
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), advice, offline }));
  } catch {
    /* storage full or blocked: the advice just isn't kept */
  }
}

/** Who may read the advice: the same check the function makes. */
function useCanSeeAdvice(): boolean {
  const role = useAuthStore((s) => s.currentEmployee?.role);
  usePlan(); // re-check when the plan arrives
  return !!role && (hasRolePermission(role, "ai.insights") || hasRolePermission(role, "reports.view"));
}

/**
 * Home's advisor as an optional helper: a small floating button (drag it out of the way) that
 * opens the advice in a panel. Closed every time Home opens; nothing on the page is reserved
 * for it. The advice is only read once the panel is first opened (then kept for KEEP_HOURS), so
 * a visit that never opens it costs no AI. Data refreshes never open or close it.
 */
export default function AiAdvisory(props: AiAdvisoryProps) {
  const ai = useModule("ai");
  const plan = usePlan();
  const role = useAuthStore((s) => s.currentEmployee?.role);
  const canSee = useCanSeeAdvice();
  const isOwner = role === "Owner" || role === "Admin" || role === "Administrator";
  const [open, setOpen] = useState(false);
  // The panel's content stays mounted after the first open, so closing and opening again
  // shows the same advice instead of asking again.
  const [used, setUsed] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useOverlay(open, close, "bottom-sheet");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  const allowed = ai && canSee;
  // The plan has no AI: still show the owner where the advisor is instead of hiding it silently.
  const locked = !ai && !!plan && isOwner;
  if (!allowed && !locked) return null;

  const toggle = () => {
    setUsed(true);
    setOpen((o) => !o);
  };

  return (
    <>
      <FloatingButton
        id="advisor-home"
        icon={open ? <X /> : <Lightbulb />}
        label={open ? `Close ${AI_NAME}` : `${AI_NAME}, your business advisor`}
        onClick={toggle}
        className="bg-amber-500 text-slate-950 hover:bg-amber-600"
      />
      {used && (
        <SheetLayer>
          {/* Backdrop: a tap outside closes, on phones and computers alike. */}
          <div
            aria-hidden="true"
            onClick={close}
            className={`fixed inset-0 bg-black/30 sm:bg-black/15 transition-opacity duration-200 motion-reduce:transition-none ${open ? "opacity-100" : "opacity-0 invisible"}`}
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`${AI_NAME}, business advisor`}
            aria-hidden={!open}
            inert={!open}
            className={`fixed flex flex-col bg-app-card text-app-text shadow-2xl ring-1 ring-app-border
              inset-x-0 bottom-0 max-h-[85dvh] rounded-t-3xl pb-[var(--inset-bottom)]
              sm:inset-x-auto sm:left-auto sm:right-4 sm:bottom-4 sm:top-[calc(var(--inset-top)+4.5rem)] sm:max-h-none sm:w-[30rem] sm:max-w-[calc(100vw-2rem)] sm:rounded-3xl sm:pb-0
              transition-[transform,opacity,visibility] duration-200 ease-out motion-reduce:transition-none
              ${open ? "translate-y-0 sm:translate-x-0 opacity-100 visible" : "translate-y-8 sm:translate-y-0 sm:translate-x-8 opacity-0 invisible"}`}
          >
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
              {allowed ? <AiAdvisoryInner {...props} onClose={close} /> : <Locked onClose={close} />}
            </div>
          </section>
        </SheetLayer>
      )}
    </>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" onClick={onClose} aria-label={`Close ${AI_NAME}`} title="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-app-text-muted hover:bg-app-bg hover:text-app-text cursor-pointer">
      <X size={18} />
    </button>
  );
}

function Title({ sub, right }: { sub: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-500"><Lightbulb size={18} /></span>
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold tracking-tight text-app-text">{AI_NAME}</h2>
          <p className="text-xs text-app-text-muted truncate">{sub}</p>
        </div>
      </div>
      {right}
    </div>
  );
}

function Locked({ onClose }: { onClose: () => void }) {
  const role = useAuthStore((s) => s.currentEmployee?.role);
  const canPlans = !!role && canOpenScreen(role, "business-management");
  return (
    <div className="flex flex-col gap-3">
      <Title sub="Your business advisor: strengths, weak spots and what to do next." right={<CloseButton onClose={onClose} />} />
      <div className="flex items-center gap-2 text-xs text-app-text-muted">
        <Lock size={13} /> Needs AI on your plan
        {canPlans && (
          <button type="button" onClick={() => openScreen("business-management")} className="ml-1 inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-app-text ring-1 ring-app-border hover:bg-app-bg cursor-pointer">
            See plans <ArrowRight size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

function AiAdvisoryInner({ businessId, metrics, period, fallback, ready, onClose }: AiAdvisoryProps & { onClose: () => void }) {
  const role = useAuthStore((s) => s.currentEmployee?.role);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [question, setQuestion] = useState("");
  const [done, setDone] = useState<Record<string, boolean>>({});
  // The latest figures, read when the request goes out (not when the period changed).
  const latest = useRef({ metrics, fallback });
  latest.current = { metrics, fallback };

  const analyse = useCallback(async (ask: string | null) => {
    if (!businessId) return;
    setBusy(true);
    try {
      const raw: unknown = await SupabaseService.callEdgeFunction("bi-analyze", { businessId, metrics: latest.current.metrics, period, customQuestion: ask });
      const res = (raw instanceof Response ? await raw.json() : raw) as { success?: boolean; error?: string; analysis?: Advice } | null;
      if (!res?.success || !res.analysis?.headline) throw new Error(res?.error || "No advice returned");
      const fresh = res.analysis;
      setAdvice(fresh);
      setOffline(false);
      // Only plain advice is kept; an answer to a question is for this visit.
      if (!ask) writeCache(cacheKey(businessId, period), fresh);
    } catch (err) {
      console.warn("bi-analyze unavailable, showing a summary built from local figures", err);
      const local = latest.current.fallback();
      setAdvice(local);
      setOffline(true);
      if (!ask) writeCache(cacheKey(businessId, period), local, true);
    } finally {
      setBusy(false);
      setDone({});
    }
  }, [businessId, period.start, period.end]); // eslint-disable-line react-hooks/exhaustive-deps

  // Open Home → advice is there: from the kept copy, or read once the figures have loaded.
  useEffect(() => {
    if (!businessId) return;
    const kept = readCache(cacheKey(businessId, period));
    if (kept) {
      setAdvice(kept.advice);
      setOffline(!!kept.offline);
      return;
    }
    setAdvice(null);
    if (!ready) return;
    const t = window.setTimeout(() => void analyse(null), SETTLE_MS);
    return () => window.clearTimeout(t);
  }, [businessId, period.start, period.end, ready, analyse]);

  const go = (screen: string) => {
    if (role && canOpenScreen(role, screen)) openScreen(screen);
  };
  const doneCount = advice ? advice.actions.filter((a) => done[a.title]).length : 0;

  return (
    <div>
      <Title
        sub="Your business advisor. Reads sales, money, stock, staff and customers."
        right={
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => void analyse(null)} disabled={busy} aria-label="Read the figures again" title="Read the figures again" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-app-text-muted hover:bg-app-bg hover:text-app-text cursor-pointer disabled:opacity-50">
              <RefreshCw size={16} className={busy ? "animate-spin" : ""} />
            </button>
            <CloseButton onClose={onClose} />
          </div>
        }
      />

      {!advice && (
        <Loader className="mt-4" label={busy || ready ? `${AI_NAME} is reading the figures…` : "Loading the figures…"} />
      )}

      {advice && (
        <div className={`mt-4 space-y-5 transition-opacity ${busy ? "opacity-50" : ""}`}>
          {offline && <p className="text-xs text-app-text-muted">{AI_NAME} could not be reached. This summary is from the figures on this screen.</p>}
          {!offline && advice.fromBooks === false && <p className="text-xs text-app-text-muted">From sales and stock only.</p>}

          {/* The verdict */}
          <div className="flex items-start gap-3">
            <span className={`shrink-0 mt-0.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${HEALTH[advice.health]?.cls || HEALTH.watch.cls}`}>
              {HEALTH[advice.health]?.label || HEALTH.watch.label}
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold leading-snug text-app-text">{advice.headline}</p>
              {advice.healthReason && <p className="mt-0.5 text-xs text-app-text-muted">{advice.healthReason}</p>}
            </div>
          </div>

          {advice.answer && (
            <div className="rounded-xl bg-brand-500/5 ring-1 ring-brand-500/20 p-3">
              <h3 className="text-xs font-semibold text-app-text-muted">Your question</h3>
              <p className="mt-1 text-sm leading-relaxed text-app-text">{advice.answer}</p>
            </div>
          )}

          {/* The figures, worked out from the books, not by the AI */}
          {!!advice.scorecard?.length && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {advice.scorecard.map((s) => (
                <div key={s.label} className="rounded-xl bg-app-bg p-3 min-w-0">
                  <div className="text-[11px] text-app-text-muted truncate">{s.label}</div>
                  <div className={`text-sm font-semibold tabular-nums truncate ${TONE_CLASS[s.tone ?? ""] ?? "text-app-text"}`}>{s.value}</div>
                  {s.note && <div className="text-[10px] text-app-text-muted truncate">{s.note}</div>}
                </div>
              ))}
            </div>
          )}

          {/* Strengths and weak spots, side by side */}
          {(!!advice.strengths?.length || !!advice.weaknesses?.length) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Points title="Going well" icon={<TrendingUp size={14} />} tone="var(--good)" items={advice.strengths || []} />
              <Points title="Weak spots" icon={<TrendingDown size={14} />} tone="var(--bad, #dc2626)" items={advice.weaknesses || []} />
            </div>
          )}

          {/* What to do, most valuable first */}
          {!!advice.actions.length && (
            <div>
              <h3 className="text-xs font-semibold text-app-text-muted">Do this week ({doneCount}/{advice.actions.length})</h3>
              <ul className="mt-2 space-y-1.5">
                {advice.actions.map((a) => (
                  <li key={a.title} className="flex items-start gap-2 rounded-xl px-2 py-2 hover:bg-app-bg">
                    <button type="button" onClick={() => setDone((d) => ({ ...d, [a.title]: !d[a.title] }))} aria-label={done[a.title] ? "Mark not done" : "Mark done"} className="mt-0.5 shrink-0 cursor-pointer">
                      {done[a.title] ? <CheckCircle size={16} className="text-[var(--good)]" /> : <Square size={16} className="text-app-text-muted" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-medium ${done[a.title] ? "line-through text-app-text-muted" : "text-app-text"}`}>
                        {a.title}
                        {a.amount > 0 && <span className="ml-1.5 text-xs font-semibold text-brand-500 tabular-nums">{formatMoney(a.amount)}</span>}
                      </p>
                      {a.why && <p className="text-xs text-app-text-muted leading-snug">{a.why}</p>}
                    </div>
                    {a.screen && a.screen !== "home" && role && canOpenScreen(role, a.screen) && (
                      <button type="button" onClick={() => go(a.screen)} className="shrink-0 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-app-text ring-1 ring-app-border hover:bg-app-card cursor-pointer">
                        Open <ArrowRight size={12} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {!!advice.whatHappened.length && (
              <div>
                <h3 className="text-xs font-semibold text-app-text-muted">Why: what happened</h3>
                <ul className="mt-2 space-y-1.5 text-sm text-app-text list-disc pl-4">
                  {advice.whatHappened.map((t, i) => <li key={i} className="leading-snug">{t}</li>)}
                </ul>
              </div>
            )}
            <div className="space-y-5">
              {advice.cash && (
                <div>
                  <h3 className="text-xs font-semibold text-app-text-muted">Cash</h3>
                  <p className="mt-2 text-sm leading-relaxed text-app-text">{advice.cash}</p>
                </div>
              )}
              {!!advice.watchOuts.length && (
                <div>
                  <h3 className="text-xs font-semibold text-app-text-muted">Watch out</h3>
                  <ul className="mt-2 space-y-1.5 text-sm text-app-text list-disc pl-4">
                    {advice.watchOuts.map((t, i) => <li key={i} className="leading-snug">{t}</li>)}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <form
        className="mt-5 flex flex-col sm:flex-row gap-2"
        onSubmit={(e) => { e.preventDefault(); if (!busy && question.trim()) void analyse(question.trim()); }}
      >
        <TextInput
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder={`Ask ${AI_NAME}, e.g. Why did profit drop?`}
          className="flex-1 min-w-0 !h-12"
          inputClassName="text-base"
          aria-label={`Ask ${AI_NAME}`}
        />
        <button type="submit" disabled={busy || !question.trim()} className="shrink-0 rounded-full bg-brand-500 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer disabled:opacity-50">
          {busy ? "Reading…" : "Ask"}
        </button>
      </form>
    </div>
  );
}

function Points({ title, icon, tone, items }: { title: string; icon: React.ReactNode; tone: string; items: AdvicePoint[] }) {
  if (!items.length) return null;
  return (
    <div className="rounded-xl p-3" style={{ background: `color-mix(in srgb, ${tone} 8%, var(--app-card))`, border: `1px solid color-mix(in srgb, ${tone} 25%, transparent)` }}>
      <h3 className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: tone }}>{icon}{title}</h3>
      <ul className="mt-2 space-y-2">
        {items.map((p) => (
          <li key={p.title}>
            <p className="text-sm font-medium text-app-text leading-snug">{p.title}</p>
            {p.why && <p className="text-xs text-app-text-muted leading-snug">{p.why}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
