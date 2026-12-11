import { configManager } from "./configManager";

type NetworkListener = (isOnline: boolean) => void;

/** A check that takes longer than this counts as "no connection" (slow mobile data needs room). */
const CHECK_TIMEOUT_MS = 10 * 1000;
/** While online, one failed check is retried once after this before the app says "offline". */
const RECHECK_AFTER_MS = 2 * 1000;
/** While online, check this often. While offline, back off 5 s, 10 s, then 30 s. */
const ONE_SECOND_MS = 1000;
const ONLINE_EVERY_MS = 30 * ONE_SECOND_MS;
const OFFLINE_STEPS_MS = [5 * ONE_SECOND_MS, 10 * ONE_SECOND_MS, 30 * ONE_SECOND_MS];

/**
 * Whether the app can reach OUR server. `navigator.onLine` only says a network card is up
 * (often stuck on Linux, and true behind hotspot login pages), so it is never trusted alone:
 * the answer comes from a short request to the Supabase health endpoint.
 */
class NetworkService {
  private onlineStatus = typeof navigator === "undefined" || navigator.onLine !== false;
  private listeners: Set<NetworkListener> = new Set();
  private checking: Promise<void> | null = null;
  private offlineChecks = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  // Each answer carries the number of the check that started it; an older answer is ignored.
  private latestCheck = 0;

  constructor() {
    if (typeof window === "undefined") return;
    window.addEventListener("online", () => void this.verifyConnection());
    window.addEventListener("offline", () => this.setOnline(false));
    window.addEventListener("focus", () => void this.verifyConnection());
    // A failed request to the server is a strong hint the connection dropped.
    window.addEventListener("network-action-failed", () => void this.verifyConnection());
    // A request that worked proves we are online without a ping.
    window.addEventListener("network-action-ok", () => this.markReachable());
    setTimeout(() => void this.verifyConnection(), ONE_SECOND_MS);
  }

  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    const wait = this.onlineStatus
      ? ONLINE_EVERY_MS
      : OFFLINE_STEPS_MS[Math.min(this.offlineChecks, OFFLINE_STEPS_MS.length - 1)];
    this.timer = setTimeout(() => void this.verifyConnection(), wait);
  }

  /** One check at a time: callers during a running check share its result. */
  public verifyConnection(): Promise<void> {
    if (this.checking) return this.checking;
    this.checking = this.guardedCheck();
    return this.checking;
  }

  private async guardedCheck() {
    try {
      await this.runCheck();
    } finally {
      this.checking = null;
      this.schedule();
    }
  }

  private async runCheck() {
    const id = ++this.latestCheck;
    const apply = (ok: boolean) => {
      if (id !== this.latestCheck) return;
      if (ok) this.offlineChecks = 0;
      else this.offlineChecks++;
      this.setOnline(ok);
    };
    if (typeof navigator !== "undefined" && !navigator.onLine) return apply(false);
    if (await this.pingServer()) return apply(true);
    // One slow or dropped ping on mobile data is common. While we think we're online, ask once
    // more before telling the person they're offline.
    if (this.onlineStatus) {
      await new Promise((resolve) => setTimeout(resolve, RECHECK_AFTER_MS));
      if (await this.pingServer()) return apply(true);
    }
    apply(false);
  }

  private async pingServer(): Promise<boolean> {
    try {
      const { supabaseUrl, supabaseAnonKey } = configManager.getConfig();
      const res = await fetch(`${supabaseUrl}/auth/v1/health`, {
        cache: "no-store",
        headers: { apikey: supabaseAnonKey },
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      });
      // Any HTTP answer from our server means the network works; a login page from a
      // hotspot would not carry the server's JSON.
      return (res.headers.get("content-type") || "").includes("json");
    } catch {
      return false;
    }
  }

  /** Checks now (not the last saved answer) and says whether the server can be reached. */
  public async confirmOnline(): Promise<boolean> {
    await this.verifyConnection();
    return this.onlineStatus;
  }

  private markReachable() {
    this.latestCheck++;
    this.offlineChecks = 0;
    this.setOnline(true);
  }

  /** The last known answer. */
  public isOnline(): boolean {
    return this.onlineStatus;
  }

  /** Debug override only. */
  public toggleNetwork(): boolean {
    this.setOnline(!this.onlineStatus);
    return this.onlineStatus;
  }

  private setOnline(status: boolean) {
    if (this.onlineStatus === status) return;
    this.onlineStatus = status;
    this.listeners.forEach((listener) => {
      try {
        listener(status);
      } catch (e) {
        console.error("Error in network status listener:", e);
      }
    });
    this.schedule();
  }

  public subscribe(listener: NetworkListener): () => void {
    this.listeners.add(listener);
    listener(this.onlineStatus);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const networkService = new NetworkService();

/** What to tell someone who tries something that needs our server while the app is offline. */
export function needsInternetMessage(what: string): string {
  return `You're offline, so you can't ${what} right now. Connect to the internet and try again.`;
}

/**
 * The message when the app is offline, otherwise null: use to stop an action before it starts.
 * A saved "offline" answer is checked again first, so a stale answer never blocks someone
 * whose internet is working.
 */
export async function offlineBlock(what: string): Promise<string | null> {
  if (networkService.isOnline()) return null;
  return (await networkService.confirmOnline()) ? null : needsInternetMessage(what);
}
