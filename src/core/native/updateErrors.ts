// src/core/native/updateErrors.ts
// One list of everything that can go wrong while updating, with the single message
// people see for each. Raw errors (HTTP codes, Rust/Java text) are only logged.
//
// "Temporary" errors are the server's or the network's fault (GitHub answering 502/504,
// a dropped connection, a timeout). They are retried on the spot, and a background check
// that still fails stays quiet and tries again later instead of showing a red banner.

export type UpdateErrorCode =
  | "OFFLINE"
  | "SERVER_UNAVAILABLE"
  | "NETWORK"
  | "BAD_MANIFEST"
  | "DOWNLOAD_FAILED"
  | "CORRUPT_DOWNLOAD"
  | "BAD_SIGNATURE"
  | "SIGNATURE_MISMATCH"
  | "NOT_NEWER"
  | "BAD_APK"
  | "NEEDS_PERMISSION"
  | "NOT_DOWNLOADED"
  | "INSTALL_FAILED"
  | "SIGN_IN_NEEDED"
  | "NO_RELEASE"
  | "UNKNOWN";

export const UPDATE_MESSAGES: Record<UpdateErrorCode, string> = {
  OFFLINE: "You're offline. Connect and try again.",
  SERVER_UNAVAILABLE: "Update server isn't responding. It will retry.",
  NETWORK: "Couldn't reach the update server. Check connection.",
  BAD_MANIFEST: 'Update details unreadable. The app will retry.',
  DOWNLOAD_FAILED: 'Download stopped early. Tap Try again.',
  CORRUPT_DOWNLOAD: "The download was damaged. Tap Try again.",
  BAD_SIGNATURE: "Update couldn't be verified, so not installed.",
  SIGNATURE_MISMATCH:
    'Signed with a different key. Uninstall Denso POS, then install the latest.',
  NOT_NEWER: "The downloaded update isn't newer than this app.",
  BAD_APK: "The downloaded file isn't a valid Denso POS app.",
  NEEDS_PERMISSION: 'Allow Denso POS to install updates, then tap Install.',
  NOT_DOWNLOADED: "The update hasn't been downloaded yet.",
  INSTALL_FAILED: "The update couldn't be installed. Tap Try again.",
  // Denso POS Test only: its builds are private (workers/test-downloads).
  SIGN_IN_NEEDED: 'Sign in to the test system for Denso POS Test updates.',
  // The update file isn't published (yet): nothing to install, which is the same as up to date.
  NO_RELEASE: "No new version has been published.",
  UNKNOWN: "Something went wrong while updating. Tap Try again.",
};

/** Worth retrying: the next attempt may well work. */
const TEMPORARY = new Set<UpdateErrorCode>(["SERVER_UNAVAILABLE", "NETWORK", "DOWNLOAD_FAILED", "CORRUPT_DOWNLOAD", "BAD_MANIFEST"]);
/** This exact version will never install here; don't download it again on our own. */
const PERMANENT = new Set<UpdateErrorCode>(["SIGNATURE_MISMATCH", "NOT_NEWER", "BAD_APK", "BAD_SIGNATURE"]);

export class UpdateError extends Error {
  readonly code: UpdateErrorCode;
  /** The original error text, for logs only. */
  readonly detail: string;
  constructor(code: UpdateErrorCode, detail = "") {
    super(UPDATE_MESSAGES[code]);
    this.name = "UpdateError";
    this.code = code;
    this.detail = detail;
  }
  get temporary(): boolean {
    return TEMPORARY.has(this.code);
  }
  get permanent(): boolean {
    return PERMANENT.has(this.code);
  }
}

export type UpdateStage = "check" | "download" | "install";

/** Maps an HTTP status to a code. */
export function codeForHttp(status: number, stage: UpdateStage): UpdateErrorCode {
  if (status >= 500 || status === 429 || status === 408) return "SERVER_UNAVAILABLE";
  // The Denso POS Test download server refuses anyone not signed in as test staff.
  if (stage === "check" && (status === 401 || status === 403)) return "SIGN_IN_NEEDED";
  if (stage === "check" && (status === 404 || status === 410)) return "NO_RELEASE"; // nothing published yet
  if (stage === "check") return "BAD_MANIFEST";
  return "DOWNLOAD_FAILED";
}

/** Turns anything thrown by fetch, the Tauri updater or the Android plugin into an UpdateError. */
export function toUpdateError(err: unknown, stage: UpdateStage): UpdateError {
  if (err instanceof UpdateError) return err;
  const anyErr = err as { code?: unknown; message?: unknown } | null;
  const detail =
    typeof err === "string" ? err : typeof anyErr?.message === "string" ? anyErr.message : String(err ?? "");
  const text = detail.toLowerCase();
  const code = typeof anyErr?.code === "string" ? anyErr.code : "";

  // Codes the Android plugin sends.
  if (code && code in UPDATE_MESSAGES) return new UpdateError(code as UpdateErrorCode, detail);
  if (code === "HTTP" || code === "NETWORK_ERROR") {
    const status = Number(/http\s*(\d{3})/i.exec(detail)?.[1] ?? 0);
    return new UpdateError(status ? codeForHttp(status, stage) : "NETWORK", detail);
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) return new UpdateError("OFFLINE", detail);

  const http = /(?:http|status(?: code)?|response code:?)\s*(\d{3})\b/i.exec(detail);
  if (http) return new UpdateError(codeForHttp(Number(http[1]), stage), detail);

  // Tauri updater ("Could not fetch a valid release JSON from the remote" = every endpoint failed).
  if (text.includes("valid release json")) return new UpdateError("SERVER_UNAVAILABLE", detail);
  if (text.includes("signature")) return new UpdateError("BAD_SIGNATURE", detail);
  if (/(json|deserializ|decod|parse|unexpected token|invalid type|missing field)/.test(text)) {
    return new UpdateError(stage === "check" ? "BAD_MANIFEST" : "DOWNLOAD_FAILED", detail);
  }
  if (/(damaged|checksum|sha-?256|hash)/.test(text)) return new UpdateError("CORRUPT_DOWNLOAD", detail);
  if (/(timed? ?out|timeout|connection|network|dns|resolve|unreachable|reset|refused|socket|ssl|tls|eof|request)/.test(text)) {
    return new UpdateError(stage === "download" ? "DOWNLOAD_FAILED" : "NETWORK", detail);
  }
  if (stage === "download") return new UpdateError("DOWNLOAD_FAILED", detail);
  if (stage === "install") return new UpdateError("INSTALL_FAILED", detail);
  return new UpdateError("UNKNOWN", detail);
}

/**
 * Runs fn, retrying temporary failures after each delay in turn (so delays.length + 1 attempts).
 * Anything else is thrown at once.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  stage: UpdateStage,
  delaysMs: number[] = [2_000, 6_000],
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const error = toUpdateError(err, stage);
      if (!error.temporary || attempt >= delaysMs.length) throw error;
      console.warn(`[UpdateService] ${error.code}, retrying (${attempt + 1}/${delaysMs.length}):`, error.detail);
      await sleep(delaysMs[attempt]);
    }
  }
}
