// src/app/auth/AuthKit.tsx
// The building blocks every sign-in, sign-up, join and reset screen uses, so they all sit the same
// way on a phone:
//   * a title (left aligned) and one plain line under it;
//   * fields, then the actions at the bottom of the content: one full-width main button (48px,
//     easy to reach with a thumb) and at most one quiet link under it, centred;
//   * text is 14px or larger; labels are sentence case.
// Step screens (verify, reset, the second step of joining) have a back arrow instead of the tabs.
import React from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { Loader } from '@/src/components/shared/Loader';

/** Title and one line of help. With onBack it is a step screen (back arrow, no tabs). */
export function StepTitle({
  title,
  children,
  onBack,
  backLabel = 'Back',
}: {
  readonly title: string;
  readonly children?: React.ReactNode;
  readonly onBack?: () => void;
  readonly backLabel?: string;
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="-ml-2 mb-1 inline-flex h-10 w-max items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-app-text-muted hover:bg-app-bg hover:text-app-text"
        >
          <ArrowLeft size={18} aria-hidden /> {backLabel}
        </button>
      )}
      <h2 className="font-display text-[1.375rem] leading-tight font-semibold tracking-tight text-app-text">{title}</h2>
      {children && <p className="text-sm leading-relaxed text-app-text-muted">{children}</p>}
    </div>
  );
}

/** The bottom of a screen: main button first, then one quiet link. Pushed down when there is room. */
export function Actions({ children }: { readonly children: React.ReactNode }): React.JSX.Element {
  return <div className="mt-auto flex flex-col gap-2 pt-2">{children}</div>;
}

export function PrimaryButton({
  children,
  busy,
  busyText,
  disabled,
  type = 'submit',
  onClick,
}: {
  readonly children: React.ReactNode;
  readonly busy?: boolean;
  /** What is happening, e.g. "Checking the code…". */
  readonly busyText?: string;
  readonly disabled?: boolean;
  readonly type?: 'submit' | 'button';
  readonly onClick?: () => void;
}): React.JSX.Element {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-[0.9375rem] font-semibold text-slate-950 transition hover:bg-amber-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
    >
      {busy && <Loader size="inline" px={18} />}
      {busy && busyText ? busyText : children}
    </button>
  );
}

/** A second choice with the same weight as a field (e.g. "Scan the QR code"). */
export function OutlineButton({
  children,
  onClick,
  disabled,
}: {
  readonly children: React.ReactNode;
  readonly onClick: () => void;
  readonly disabled?: boolean;
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-12 w-full min-w-0 items-center justify-center gap-2 rounded-xl border border-app-border bg-app-card px-3 text-sm font-medium text-app-text transition hover:bg-app-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-50 [&>svg]:shrink-0 [&>svg]:text-amber-600"
    >
      {children}
    </button>
  );
}

/** A quiet link-style button. Tall enough to tap (40px). */
export function TextButton({
  children,
  onClick,
  disabled,
  align = 'center',
}: {
  readonly children: React.ReactNode;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly align?: 'center' | 'end';
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-10 items-center rounded-lg px-2 text-sm font-medium text-amber-700 hover:text-amber-800 hover:underline underline-offset-4 disabled:text-app-text-muted disabled:no-underline ${
        align === 'end' ? 'self-end -mr-2' : 'self-center'
      }`}
    >
      {children}
    </button>
  );
}

/** An error or a confirmation, above the fields it is about. */
export function Notice({ tone, children }: { readonly tone: 'error' | 'success'; readonly children: React.ReactNode }): React.JSX.Element {
  const error = tone === 'error';
  return (
    <div
      role={error ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm leading-snug ${
        error ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
      }`}
    >
      {error ? <AlertCircle size={18} className="mt-px shrink-0" aria-hidden /> : <CheckCircle2 size={18} className="mt-px shrink-0" aria-hidden />}
      <span className="min-w-0">{children}</span>
    </div>
  );
}

/** Small print under the actions (terms). */
export function FinePrint({ children }: { readonly children: React.ReactNode }): React.JSX.Element {
  return <p className="text-center text-[0.8125rem] leading-relaxed text-app-text-muted">{children}</p>;
}

/** The business someone is about to join, as found from their code. */
export function JoiningCard({
  business,
  detail,
}: {
  readonly business: string;
  readonly detail: string;
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-50 px-4 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 font-display text-lg font-semibold text-slate-950" aria-hidden>
        {business.trim().charAt(0).toUpperCase() || '?'}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[0.9375rem] font-semibold text-app-text">{business}</span>
        <span className="block text-sm text-app-text-muted">{detail}</span>
      </span>
    </div>
  );
}
