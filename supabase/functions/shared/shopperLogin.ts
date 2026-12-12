// Helpers for per-company shopper logins (Part C). Pure and testable; shop-auth wires them up.

import { outsideCallSignal } from "./timeouts.ts";
export const PASSWORD_MIN = 8;

export const normaliseEmail = (s: string): string => String(s ?? "").trim().toLowerCase();

/** A plain address has one "@" with text on both sides and a dot after it. */
export function looksLikeEmail(s: string): boolean {
  const at = s.indexOf("@");
  return at > 0 && at === s.lastIndexOf("@") && s.indexOf(".", at) > at + 1 && !s.endsWith(".") && !s.includes(" ");
}

/** The internal login email. Never shown, never mailed, and holds nothing about the shopper. */
export function aliasEmail(id: string, domain: string = Deno.env.get("ALIAS_DOMAIN") ?? "shoppers.invalid"): string {
  return `shopper-${id}@${domain}`;
}

export interface GoogleClaims { sub: string; email: string; name?: string; given_name?: string; family_name?: string }
export interface GoogleKey { kid: string; kty: string; n: string; e: string; alg?: string }

const b64 = (s: string): Uint8Array<ArrayBuffer> => {
  const std = s.split("-").join("+").split("_").join("/");
  const bin = atob(std + "=".repeat((4 - (std.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
};
const json = (s: string) => JSON.parse(new TextDecoder().decode(b64(s)));

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

let cachedKeys: { at: number; keys: GoogleKey[] } | null = null;
export async function googleKeys(): Promise<GoogleKey[]> {
  if (cachedKeys && Date.now() - cachedKeys.at < 3_600_000) return cachedKeys.keys;
  const res = await fetch("https://www.googleapis.com/oauth2/v3/certs", { signal: outsideCallSignal() });
  const keys = ((await res.json()).keys ?? []) as GoogleKey[];
  cachedKeys = { at: Date.now(), keys };
  return keys;
}

/**
 * Checks a Google ID token: signature (RS256), issuer, audience (one client ID, or a list of
 * them for the staff app's web, desktop and Android clients), expiry, the nonce (the page sends
 * Google the SHA-256 of a random value and us the value itself) and a verified email. Throws on any
 * failure, always with the same words.
 */
export async function verifyGoogleIdToken(
  token: string,
  opts: { audience: string | readonly string[]; nonce: string; now: number; keys?: GoogleKey[] },
): Promise<GoogleClaims> {
  const bad = () => new Error("Google sign-in failed.");
  try {
    const parts = String(token).split(".");
    const audiences = (typeof opts.audience === "string" ? [opts.audience] : opts.audience).filter((a) => !!a);
    if (parts.length !== 3 || audiences.length === 0 || !opts.nonce) throw bad();
    const header = json(parts[0]);
    const claims = json(parts[1]);
    if (header.alg !== "RS256") throw bad();
    const jwk = (opts.keys ?? await googleKeys()).find((k) => k.kid === header.kid);
    if (!jwk) throw bad();
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const okSig = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!okSig) throw bad();
    if (claims.iss !== "accounts.google.com" && claims.iss !== "https://accounts.google.com") throw bad();
    if (typeof claims.aud !== "string" || !audiences.includes(claims.aud)) throw bad();
    if (typeof claims.exp !== "number" || claims.exp * 1000 <= opts.now) throw bad();
    if (claims.nonce !== await sha256Hex(opts.nonce)) throw bad();
    if (claims.email_verified !== true && claims.email_verified !== "true") throw bad();
    if (!claims.sub || !looksLikeEmail(String(claims.email ?? ""))) throw bad();
    return {
      sub: String(claims.sub), email: normaliseEmail(claims.email), name: claims.name ? String(claims.name) : undefined,
      given_name: claims.given_name ? String(claims.given_name) : undefined,
      family_name: claims.family_name ? String(claims.family_name) : undefined,
    };
  } catch {
    throw bad();
  }
}
