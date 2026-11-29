// supabase/functions/shared/sandboxTag.ts
// Sandbox short codes are shared by every Daraja developer, and the last registration wins, so
// once our till address is registered, other developers' test payments arrive at our
// till-callback too. Those must never become money in the app. In sandbox we therefore only
// accept C2B payments the app started itself:
//   - in-app tests post the confirmation directly and carry `_test`;
//   - "Through Safaricom" tests put a short signed tag in front of BillRefNumber, which
//     Safaricom echoes back. The tag is checked and removed before the payload is stored.
// The tag is HMAC(callback token, 10-minute window), so it can't be guessed and expires.

const TAG_LEN = 6; // "T" + 5 characters
const WINDOW_MS = 10 * 60_000;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

async function sign(token: string, window: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(token), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`c2b-test:${window}`)));
  return "T" + Array.from(mac.slice(0, TAG_LEN - 1), (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** BillRefNumber for a Safaricom test payment: tag + the account number typed (if any). */
export async function tagBillRef(token: string, billRef: string, now = Date.now()): Promise<string> {
  return (await sign(token, Math.floor(now / WINDOW_MS))) + billRef.slice(0, 20 - TAG_LEN);
}

/**
 * The account number with the tag removed, or null when the payment wasn't started by this
 * app (no tag, wrong tag, or older than 10 to 20 minutes).
 */
export async function untagBillRef(token: string, billRef: unknown, now = Date.now()): Promise<string | null> {
  const ref = String(billRef ?? "");
  if (ref.length < TAG_LEN) return null;
  const w = Math.floor(now / WINDOW_MS);
  const tag = ref.slice(0, TAG_LEN).toUpperCase();
  for (const win of [w, w - 1]) {
    if (tag === await sign(token, win)) return ref.slice(TAG_LEN);
  }
  return null;
}
