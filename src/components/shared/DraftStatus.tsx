// src/components/shared/DraftStatus.tsx
// The small "Saved to draft" chip beside an editor's title; shows what useAutoDraft is doing.
import { AlertCircle, Check, Loader2 } from 'lucide-react';
import type { DraftState } from './useAutoDraft';

const time = (ms: number) => new Date(ms).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false });

export function DraftStatus({ state, className = '' }: { state: DraftState; className?: string }) {
  const base = `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${className}`;
  if (state.status === 'saving') return <span role="status" className={`${base} bg-sky-500/15 text-sky-700 dark:text-sky-300`}><Loader2 size={12} className="animate-spin" /> Saving draft...</span>;
  if (state.status === 'error') return <span role="status" className={`${base} bg-red-500/15 text-red-700 dark:text-red-300`}><AlertCircle size={12} /> Not saved yet, will retry</span>;
  if (state.dirty) return <span role="status" className={`${base} bg-slate-500/15 text-app-text-muted`}>Unsaved changes</span>;
  if (state.savedAt) return <span role="status" className={`${base} bg-emerald-500/15 text-emerald-700 dark:text-emerald-300`}><Check size={12} /> Saved to draft {time(state.savedAt)}</span>;
  return null;
}

export default DraftStatus;
