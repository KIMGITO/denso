// "Continue with Google" for the staff app on web, Android and desktop. Login only: Google is
// asked for name and email (openid email profile), nothing else. Every route ends at the
// staff-auth edge function, which checks Google's token and decides the account
// (docs/adr/0001-google-sign-in-staff-app.md):
//   web      Google's own button (Google Identity Services) -> ID token; when Google's script
//            can't load (blocked, no Google in the browser), our own button sends the page to
//            Google and back (response_type=id_token) -> the same ID token
//   android  the phone's Google account sheet (GoogleSignInPlugin.java) -> ID token
//   desktop  the computer's browser -> back to 127.0.0.1 (google_loopback.rs) -> code,
//            which the server swaps for the token (the desktop secret never ships in the app)
// A one-time value (nonce) goes to Google hashed and to the server as it is, so a token can't be
// replayed. Env: VITE_GOOGLE_CLIENT_ID (web client, also Android), VITE_GOOGLE_DESKTOP_CLIENT_ID.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { getSupabase } from "./supabaseClient";
import { offlineBlock } from "./networkService";
import { toUserMessage } from "../utils/userError";

const WEB_CLIENT_ID: string | undefined = import.meta.env?.VITE_GOOGLE_CLIENT_ID;
const DESKTOP_CLIENT_ID: string | undefined = import.meta.env?.VITE_GOOGLE_DESKTOP_CLIENT_ID;
const GSI_SCRIPT = "https://accounts.google.com/gsi/client";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const SCOPES = "openid email profile";
const RANDOM_BYTES = 32;
const DESKTOP_WAIT_S = 300;
const BUTTON_MAX_PX = 400;
const BUTTON_DEFAULT_PX = 320;
const HEX = 16;
const HEX_DIGITS = 2;
export const GOOGLE_FAILED = 'Google sign-in failed. Try again, or use email.';

export type GooglePlatform = "web" | "android" | "desktop";
export interface GoogleSession { access_token: string; refresh_token: string }
export type GoogleOutcome =
  | { ok: true; session: GoogleSession; isNew: boolean }
  | { ok: false; error: string; cancelled?: boolean };

interface GsiId {
  initialize(o: Record<string, unknown>): void;
  renderButton(el: HTMLElement, o: Record<string, unknown>): void;
  disableAutoSelect(): void;
}
declare global {
  interface Window { google?: { accounts?: { id?: GsiId } } }
}
interface GoogleSignInNative {
  signIn(o: { serverClientId: string; nonce: string }): Promise<{ idToken: string }>;
  signOut(): Promise<void>;
}
const NativeGoogle = registerPlugin<GoogleSignInNative>("GoogleSignIn");

type TauriInvoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
function tauriInvoke(): TauriInvoke | null {
  const tauri = typeof window !== "undefined"
    ? (window as unknown as { __TAURI__?: { core?: { invoke?: TauriInvoke } } }).__TAURI__
    : undefined;
  return tauri?.core?.invoke ?? null;
}

export function googlePlatform(): GooglePlatform {
  if (tauriInvoke()) return "desktop";
  return Capacitor.getPlatform() === "android" ? "android" : "web";
}

/** The button is only shown where this build has the Google client it needs. */
export function googleAvailable(): boolean {
  return googlePlatform() === "desktop" ? !!DESKTOP_CLIENT_ID : !!WEB_CLIENT_ID;
}

const base64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).split("+").join("-").split("/").join("_").split("=").join("");
const randomText = (): string => base64Url(crypto.getRandomValues(new Uint8Array(RANDOM_BYTES)));
const sha256 = async (s: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const hex = (b: Uint8Array): string => Array.from(b).map((x) => x.toString(HEX).padStart(HEX_DIGITS, "0")).join("");

/** `raw` goes to our server, `hashed` (SHA-256 hex) to Google. */
async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = randomText();
  return { raw, hashed: hex(await sha256(raw)) };
}

/** Sends what Google gave us to staff-auth; its answer is shown as it is. */
async function callStaffAuth(body: Record<string, unknown>): Promise<GoogleOutcome> {
  const offline = await offlineBlock("sign in with Google");
  if (offline) return { ok: false, error: offline };
  try {
    const { data, error } = await getSupabase().functions.invoke("staff-auth", { body });
    if (error) {
      const context = (error as { context?: { json?: () => Promise<unknown> } }).context;
      const reply = (await context?.json?.().catch(() => null)) as { error?: unknown } | null;
      return { ok: false, error: typeof reply?.error === "string" && reply.error ? reply.error : GOOGLE_FAILED };
    }
    const s = data?.session;
    if (data?.success && typeof s?.access_token === "string" && typeof s?.refresh_token === "string") {
      return { ok: true, session: { access_token: s.access_token, refresh_token: s.refresh_token }, isNew: data.isNew === true };
    }
    return { ok: false, error: typeof data?.error === "string" ? data.error : GOOGLE_FAILED };
  } catch (err) {
    return { ok: false, error: toUserMessage(err, GOOGLE_FAILED) };
  }
}

function loadGsi(): Promise<GsiId> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SCRIPT}"]`);
    const script = existing ?? Object.assign(document.createElement("script"), { src: GSI_SCRIPT, async: true, defer: true });
    script.addEventListener("load", () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error("no gsi"))));
    script.addEventListener("error", () => reject(new Error("Google sign-in script blocked")));
    if (!existing) document.head.appendChild(script);
  });
}

/**
 * Web: draws Google's own "Continue with Google" button in `parent`. `onOutcome` runs when the
 * person has picked an account and the server has answered. Returns a sentence when Google's
 * button can't be drawn (blocked script, no client ID), else null.
 */
export async function renderGoogleWebButton(
  parent: HTMLElement,
  onStart: () => void,
  onOutcome: (o: GoogleOutcome) => void,
): Promise<string | null> {
  if (!WEB_CLIENT_ID) return GOOGLE_FAILED;
  try {
    const gsi = await loadGsi();
    const nonce = await makeNonce();
    gsi.initialize({
      client_id: WEB_CLIENT_ID,
      nonce: nonce.hashed,
      auto_select: false,
      callback: async ({ credential }: { credential: string }) => {
        onStart();
        onOutcome(await callStaffAuth({ action: "google", credential, nonce: nonce.raw }));
      },
    });
    parent.replaceChildren();
    gsi.renderButton(parent, {
      type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", logo_alignment: "left",
      width: Math.min(parent.clientWidth || BUTTON_DEFAULT_PX, BUTTON_MAX_PX),
    });
    return null;
  } catch {
    return "Google sign-in isn't available. Use your email.";
  }
}

async function signInAndroid(): Promise<GoogleOutcome> {
  if (!WEB_CLIENT_ID) return { ok: false, error: GOOGLE_FAILED };
  const nonce = await makeNonce();
  try {
    const { idToken } = await NativeGoogle.signIn({ serverClientId: WEB_CLIENT_ID, nonce: nonce.hashed });
    return callStaffAuth({ action: "google", credential: idToken, nonce: nonce.raw });
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "CANCELLED") return { ok: false, error: "", cancelled: true };
    const message = (err as { message?: string }).message;
    return { ok: false, error: code === "NO_ACCOUNT" && message ? message : GOOGLE_FAILED };
  }
}

async function signInDesktop(invoke: TauriInvoke): Promise<GoogleOutcome> {
  if (!DESKTOP_CLIENT_ID) return { ok: false, error: GOOGLE_FAILED };
  const offline = await offlineBlock("sign in with Google");
  if (offline) return { ok: false, error: offline };
  const nonce = await makeNonce();
  const verifier = randomText() + randomText();
  const challenge = base64Url(await sha256(verifier));
  const state = randomText();
  try {
    const port = await invoke<number>("google_loopback_start");
    const redirectUri = `http://127.0.0.1:${port}/callback`;
    const url = `${AUTH_URL}?${new URLSearchParams({
      client_id: DESKTOP_CLIENT_ID, redirect_uri: redirectUri, response_type: "code", scope: SCOPES,
      code_challenge: challenge, code_challenge_method: "S256", state, nonce: nonce.hashed, prompt: "select_account",
    })}`;
    await invoke("open_url", { url });
    const query = new URLSearchParams(await invoke<string>("google_loopback_wait", { timeoutSecs: DESKTOP_WAIT_S }));
    if (query.get("error")) return { ok: false, error: "", cancelled: true };
    const code = query.get("code");
    if (!code || query.get("state") !== state) return { ok: false, error: GOOGLE_FAILED };
    return callStaffAuth({ action: "google_code", code, code_verifier: verifier, redirect_uri: redirectUri, nonce: nonce.raw });
  } catch (err) {
    const message = typeof err === "string" ? err : (err as { message?: string }).message ?? "";
    if (message.includes("cancelled")) return { ok: false, error: "", cancelled: true };
    return { ok: false, error: message || GOOGLE_FAILED };
  } finally {
    // The listener is closed by the wait; this also covers a failure before it started waiting.
    await invoke("google_loopback_cancel").catch(() => undefined);
  }
}

// ── Web without Google's script: to Google and back ──────────────────────────────────────────
// Google returns to the app's own address ("/", listed under Authorised redirect URIs of the Web
// client) with #id_token=...&state=... . The raw nonce and state wait in sessionStorage.
const REDIRECT_KEY = "denso.googleRedirect";
const redirectUri = (): string => `${window.location.origin}/`;

/** What Google sent back, read and wiped from the address bar as soon as this file loads. */
const returned: URLSearchParams | null = (() => {
  if (typeof window === "undefined" || !window.location.hash.includes("state=")) return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (!params.get("id_token") && !params.get("error")) return null;
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  return params;
})();

/** Sends the page to Google's sign-in. It comes back to the app, where finishGoogleRedirect ends it. */
export async function startGoogleRedirect(): Promise<string | null> {
  if (!WEB_CLIENT_ID) return GOOGLE_FAILED;
  const offline = await offlineBlock("sign in with Google");
  if (offline) return offline;
  const nonce = await makeNonce();
  const state = randomText();
  const back = `${window.location.pathname}${window.location.search}`;
  sessionStorage.setItem(REDIRECT_KEY, JSON.stringify({ raw: nonce.raw, state, back }));
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: WEB_CLIENT_ID, redirect_uri: redirectUri(), response_type: "id_token", scope: SCOPES,
    nonce: nonce.hashed, state, prompt: "select_account",
  }).toString();
  window.location.assign(url.toString());
  return null;
}

/** After coming back from Google: signs in once (null when this page load wasn't a return). */
let redirectTaken = false;
export async function finishGoogleRedirect(): Promise<GoogleOutcome | null> {
  if (!returned || redirectTaken) return null;
  redirectTaken = true;
  const saved = sessionStorage.getItem(REDIRECT_KEY);
  sessionStorage.removeItem(REDIRECT_KEY);
  let wait: { raw?: string; state?: string; back?: string } = {};
  try { wait = saved ? JSON.parse(saved) : {}; } catch { /* nothing waiting */ }
  if (!wait.raw || wait.state !== returned.get("state")) return { ok: false, error: GOOGLE_FAILED };
  if (wait.back && wait.back !== "/") window.history.replaceState(null, "", wait.back);
  const err = returned.get("error");
  if (err) return err === "access_denied" ? { ok: false, error: "", cancelled: true } : { ok: false, error: GOOGLE_FAILED };
  return callStaffAuth({ action: "google", credential: returned.get("id_token"), nonce: wait.raw });
}

/** Android and desktop: run the whole Google sign-in. (Web uses renderGoogleWebButton.) */
export function signInWithGoogleNative(): Promise<GoogleOutcome> {
  const invoke = tauriInvoke();
  if (invoke) return signInDesktop(invoke);
  return signInAndroid();
}

/** Desktop: stop waiting for the browser (the person pressed Cancel). */
export async function cancelGoogleDesktop(): Promise<void> {
  try {
    await tauriInvoke()?.("google_loopback_cancel");
  } catch {
    // Already stopped.
  }
}

/** On sign-out: next time Google asks which account instead of reusing the last one. */
export async function forgetGoogleChoice(): Promise<void> {
  try {
    if (googlePlatform() === "android") await NativeGoogle.signOut();
    else window.google?.accounts?.id?.disableAutoSelect();
  } catch {
    // Nothing to forget.
  }
}
