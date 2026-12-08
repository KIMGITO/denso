// Every call to a service outside our own database gets a time limit, so one slow or silent
// provider can't hold a request (and the person waiting on it) forever.

const OUTSIDE_CALL_MS = 15000;

/** Pass as `signal` on fetch. A call that hits it throws, and the caller treats the result as unknown. */
export function outsideCallSignal(): AbortSignal {
  return AbortSignal.timeout(OUTSIDE_CALL_MS);
}
