// Unsubscribe links in advert emails: "<customer id>.<signature>". The signature is an HMAC of
// the id with EMAIL_UNSUB_SECRET (or the service key when that isn't set), so nobody can
// unsubscribe someone else by guessing ids, and no table is needed.
import { safeEqual } from "./guard.ts";

const encoder = new TextEncoder();

function secret(): string {
  return Deno.env.get("EMAIL_UNSUB_SECRET") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

function base64url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function sign(id: string, key: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", k, encoder.encode(`unsubscribe:${id}`)));
}

export async function makeUnsubscribeToken(customerId: string, key = secret()): Promise<string> {
  if (!key) throw new Error("No secret for unsubscribe links.");
  return `${customerId}.${await sign(customerId, key)}`;
}

/** The customer id when the token is genuine, otherwise null. */
export async function readUnsubscribeToken(token: string, key = secret()): Promise<string | null> {
  const [id, signature] = String(token || "").split(".");
  // A customer id: matches "c1000000-0000-0000-0000-000000000000", rejects "x' or 1=1".
  // https://regex101.com/?regex=%5E%5B0-9a-f-%5D%7B36%7D%24&flags=i&testString=c1000000-0000-0000-0000-000000000000
  if (!key || !id || !signature || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return safeEqual(signature, await sign(id, key)) ? id.toLowerCase() : null;
}
