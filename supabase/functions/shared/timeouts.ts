// Every call to a service outside our own database gets a time limit, so one slow or silent
// provider can't hold a request (and the person waiting on it) forever.

const OUTSIDE_CALL_MS = 15000;

/**
 * Pass as `signal` on fetch. A call that hits it throws, and the caller treats the result as unknown.
 * `ms` is for the few calls known to take longer (Paystack's M-Pesa prompt waits on Safaricom).
 */
export function outsideCallSignal(ms: number = OUTSIDE_CALL_MS): AbortSignal {
  return AbortSignal.timeout(ms);
}
