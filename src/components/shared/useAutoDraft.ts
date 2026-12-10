// src/components/shared/useAutoDraft.ts
// Saves a draft by itself while someone edits: a short pause after the last change, one save at a
// time, the newest value always last. A failed save keeps the change pending and tries again on
// the next change or on `flush`. Going live (Save / Publish) stays a separate, explicit action.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type DraftState = { status: 'idle' | 'saving' | 'saved' | 'error'; savedAt: number | null; dirty: boolean };

const DEFAULT_DELAY_MS = 800;

/** The saving logic without React, so it can be tested. */
export function createAutoSaver<T>({ save, delayMs = DEFAULT_DELAY_MS, equals = (a: T, b: T) => JSON.stringify(a) === JSON.stringify(b), onState }: {
  save: (value: T) => Promise<void>;
  delayMs?: number;
  equals?: (a: T, b: T) => boolean;
  onState: (s: DraftState) => void;
}) {
  let saved: { v: T } | null = null;
  let pending: { v: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let state: DraftState = { status: 'idle', savedAt: null, dirty: false };
  let dead = false;
  const set = (patch: Partial<DraftState>) => { state = { ...state, ...patch }; if (!dead) onState(state); };

  const run = (): Promise<void> => {
    if (running) return running;
    running = (async () => {
      while (pending && !dead) {
        const next = pending;
        pending = null;
        if (saved && equals(saved.v, next.v)) { set({ dirty: false }); continue; }
        set({ status: 'saving' });
        try {
          await save(next.v);
          saved = next;
          set({ status: 'saved', savedAt: Date.now(), dirty: pending !== null });
        } catch {
          // Keep the change; a newer one (if any) replaces it.
          pending = pending ?? next;
          set({ status: 'error', dirty: true });
          break;
        }
      }
    })().finally(() => { running = null; });
    return running;
  };

  return {
    /** The value the form holds right now; `initial` marks it as already saved (no save fires). */
    change(value: T, initial = false) {
      if (initial) { saved = { v: value }; pending = null; return; }
      if (saved && equals(saved.v, value) && !running) { pending = null; if (timer) clearTimeout(timer); set({ dirty: false }); return; }
      pending = { v: value };
      set({ dirty: true });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; void run(); }, delayMs);
    },
    /** Saves now (leaving the screen, pressing Save to draft). Resolves when nothing is pending or the save failed. */
    async flush() {
      if (timer) { clearTimeout(timer); timer = null; }
      await run();
    },
    dispose() { dead = true; if (timer) clearTimeout(timer); },
    get state() { return state; },
  };
}

export function useAutoDraft<T>({ value, save, delayMs, enabled = true }: {
  value: T;
  save: (value: T) => Promise<void>;
  delayMs?: number;
  /** false until the form has loaded; the first value after that counts as already saved. */
  enabled?: boolean;
}) {
  const [state, setState] = useState<DraftState>({ status: 'idle', savedAt: null, dirty: false });
  const saveRef = useRef(save);
  saveRef.current = save;
  const saver = useMemo(
    () => createAutoSaver<T>({ save: (v) => saveRef.current(v), delayMs, onState: setState }),
    [delayMs],
  );
  const first = useRef(true);
  useEffect(() => {
    if (!enabled) { first.current = true; return; }
    saver.change(value, first.current);
    first.current = false;
  }, [value, enabled, saver]);
  useEffect(() => () => saver.dispose(), [saver]);
  const flush = useCallback(() => saver.flush(), [saver]);
  return { ...state, flush };
}
