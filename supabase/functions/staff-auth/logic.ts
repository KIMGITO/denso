// The staff-auth actions (Google sign-in for the staff app), with every outside call behind
// Deps so tests can fake them. Rules: docs/adr/0001-google-sign-in-staff-app.md.
import type { GoogleClaims } from "../shared/shopperLogin.ts";
import { nameFields } from "../shop-auth/logic.ts";

export interface Session { access_token: string; refresh_token: string }
export interface Account { id: string; verified: boolean; customer: boolean }

export interface Deps {
  /** Checks a Google ID token (web button, One Tap, Android). Throws when it isn't good. */
  verifyGoogle(credential: string, nonce: string): Promise<GoogleClaims>;
  /** Desktop: swaps the code Google gave the loopback page for an ID token (server holds the secret). */
  exchangeCode(a: { code: string; codeVerifier: string; redirectUri: string }): Promise<string>;
  /** False when this email has signed in with Google too often in the last hour. */
  emailAllowed(email: string): Promise<boolean>;
  find(email: string): Promise<Account | null>;
  /** Makes a staff login with the real email, already confirmed, and returns its id. */
  createUser(a: { email: string; password: string; meta: Record<string, unknown> }): Promise<string>;
  setPassword(id: string, password: string): Promise<boolean>;
  /** staff_google_finish: verify the email; `scrub` also drops invite claims and sessions. */
  finish(id: string, sub: string, scrub: boolean): Promise<void>;
  sessionFor(id: string): Promise<Session>;
}

export interface Reply { success: boolean; error?: string; session?: Session; isNew?: boolean }

export const GOOGLE_FAILED = "Google sign-in failed. Please try again, or use your email and password.";
export const CUSTOMER_ACCOUNT = "This is a customer account. Sign in on the shop's website instead.";
export const TOO_MANY = "Too many Google sign-ins for this account in the last hour. Please try again later.";

/** PKCE code verifiers are 43 to 128 characters (RFC 7636). */
const VERIFIER_MIN = 43;

/** A password nobody knows: the account is then reached by Google, or by Forgot password. */
const unknownPassword = (): string => crypto.randomUUID() + crypto.randomUUID();

/** The desktop app's own address on this computer, as Google's loopback flow requires. */
export function isLoopback(uri: string): boolean {
  try {
    const u = new URL(uri);
    return u.protocol === "http:" && u.hostname === "127.0.0.1" && !!u.port && !u.username && !u.password;
  } catch {
    return false;
  }
}

export async function run(body: Record<string, unknown>, d: Deps): Promise<Reply> {
  const action = String(body.action ?? "");
  const nonce = String(body.nonce ?? "");
  let credential: string;
  if (action === "google") {
    credential = String(body.credential ?? "");
  } else if (action === "google_code") {
    const code = String(body.code ?? "");
    const codeVerifier = String(body.code_verifier ?? "");
    const redirectUri = String(body.redirect_uri ?? "");
    if (!code || codeVerifier.length < VERIFIER_MIN || !isLoopback(redirectUri)) return { success: false, error: GOOGLE_FAILED };
    try {
      credential = await d.exchangeCode({ code, codeVerifier, redirectUri });
    } catch {
      return { success: false, error: GOOGLE_FAILED };
    }
  } else {
    return { success: false, error: "Invalid request." };
  }

  let claims: GoogleClaims;
  try {
    claims = await d.verifyGoogle(credential, nonce);
  } catch {
    return { success: false, error: GOOGLE_FAILED };
  }
  if (!(await d.emailAllowed(claims.email))) return { success: false, error: TOO_MANY };

  const found = await d.find(claims.email);
  if (found?.customer) return { success: false, error: CUSTOMER_ACCOUNT };

  let id: string;
  let scrub = false;
  if (!found) {
    id = await d.createUser({
      email: claims.email,
      password: unknownPassword(),
      meta: { ...nameFields(claims.given_name, claims.family_name, claims.name), signup_via: "google" },
    });
  } else {
    id = found.id;
    // Never verified: whoever made it may not own the inbox. Google has proven it does, so the
    // unproven password goes (before anything else, so a failure leaves nobody signed in).
    if (!found.verified) {
      if (!(await d.setPassword(id, unknownPassword()))) return { success: false, error: GOOGLE_FAILED };
      scrub = true;
    }
  }
  await d.finish(id, claims.sub, scrub);
  return { success: true, session: await d.sessionFor(id), isNew: !found };
}
