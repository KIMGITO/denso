// src/components/shared/Steps.tsx
// Long forms in steps (owner, 2026-12-30): numbered steps on top, one step's fields at a time,
// Back and Next at the bottom. Every step can be opened by tapping it, so nothing is hidden for good.
import { Check } from 'lucide-react';

export interface StepItem<T extends string> {
  id: T;
  label: string;
  /** Can't be opened yet; `why` says what to do first. */
  locked?: boolean;
  why?: string;
}

export function Steps<T extends string>({ steps, active, onChange, className = '' }: {
  steps: readonly StepItem<T>[];
  active: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  const at = steps.findIndex((s) => s.id === active);
  return (
    <ol aria-label="Steps" className={`flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 ${className}`}>
      {steps.map((s, i) => {
        const on = s.id === active;
        const done = i < at;
        return (
          <li key={s.id} className="flex shrink-0 items-center gap-1.5">
            {i > 0 && <span aria-hidden className={`h-px w-4 ${done || on ? 'bg-amber-500' : 'bg-app-border'}`} />}
            <button
              type="button"
              disabled={s.locked}
              title={s.locked ? s.why : undefined}
              aria-current={on ? 'step' : undefined}
              onClick={() => onChange(s.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                on ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  : 'border-app-border text-app-text-muted hover:bg-app-card cursor-pointer'
              }`}
            >
              <span className={`grid size-4 place-items-center rounded-full text-[10px] ${on || done ? 'bg-amber-500 text-slate-950' : 'bg-app-bg'}`}>
                {done ? <Check size={10} aria-hidden /> : i + 1}
              </span>
              {s.label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Back and Next under a step. The last step's button finishes (onFinish) instead of going on. */
export function StepButtons<T extends string>({ steps, active, onChange, finishLabel, onFinish, busy }: {
  steps: readonly StepItem<T>[];
  active: T;
  onChange: (id: T) => void;
  finishLabel?: string;
  onFinish?: () => void;
  busy?: boolean;
}) {
  const i = steps.findIndex((s) => s.id === active);
  const prev = steps[i - 1];
  const next = steps[i + 1];
  const goOn = !!next && !next.locked;
  const base = 'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  return (
    <div className="flex items-center justify-between gap-2">
      {prev ? (
        <button type="button" className={`${base} border border-app-border text-app-text hover:bg-app-bg`} onClick={() => onChange(prev.id)}>Back</button>
      ) : <span />}
      {goOn && (
        <button type="button" className={`${base} bg-amber-500 text-slate-950 hover:bg-amber-600`} onClick={() => onChange(next!.id)}>Next: {next!.label}</button>
      )}
      {!goOn && onFinish && finishLabel && (
        <button type="button" disabled={busy} className={`${base} bg-amber-500 text-slate-950 hover:bg-amber-600`} onClick={onFinish}>{finishLabel}</button>
      )}
    </div>
  );
}
