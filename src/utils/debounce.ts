/** Runs fn only once calls have paused for `ms`, with the last arguments. */
export function debounced<A extends unknown[]>(
  fn: (...args: A) => void,
  ms: number,
  timers: { set: (fn: () => void, ms: number) => unknown; clear: (t: unknown) => void } = {
    set: (f, t) => setTimeout(f, t),
    clear: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  },
): (...args: A) => void {
  let pending: unknown = null;
  return (...args: A) => {
    if (pending !== null) timers.clear(pending);
    pending = timers.set(() => { pending = null; fn(...args); }, ms);
  };
}
