// supabase/functions/shared/kenyaPhone.ts
// Kenyan mobile numbers: one place that reads a number, says which network it was issued to
// and which mobile money prompt can reach it. Used by the app, the website and the edge
// functions (no imports, so Deno and Vite both load it).
//
// Numbers can be ported to another network, so the prefix is a HINT. The server re-checks it
// and only accepts the other network when staff (or the customer) said the number moved.

export type KenyaNetwork = "safaricom" | "airtel" | "telkom" | "equitel" | "faiba";
export type PromptProvider = "mpesa" | "airtel";

/**
 * Mobile prefixes as allocated by the Communications Authority of Kenya, written as dialled
 * locally ("0700-0729"). Checked against the CA numbering plan, 2026-11. When a new range is
 * announced, add it here; src/test/runTests.ts lists known numbers for each network.
 */
export const KENYA_PREFIXES: Readonly<Record<KenyaNetwork, readonly string[]>> = {
  safaricom: ["0700-0729", "0740-0743", "0745-0746", "0748", "0757-0759", "0768-0769", "0790-0799", "0110-0115"],
  airtel: ["0730-0739", "0750-0756", "0762", "0780-0789", "0100-0102"],
  telkom: ["0770-0779"],
  equitel: ["0763-0766"],
  faiba: ["0747"],
};

export const NETWORK_NAMES: Readonly<Record<KenyaNetwork, string>> = {
  safaricom: "Safaricom", airtel: "Airtel", telkom: "Telkom", equitel: "Equitel", faiba: "Faiba",
};

export const PROVIDER_NAMES: Readonly<Record<PromptProvider, string>> = { mpesa: "M-Pesa", airtel: "Airtel Money" };

/** Which prompt reaches a network's lines. Telkom, Equitel and Faiba have none here. */
export const PROVIDER_OF_NETWORK: Readonly<Partial<Record<KenyaNetwork, PromptProvider>>> = { safaricom: "mpesa", airtel: "airtel" };

const COUNTRY_CODE = "254";
const LOCAL_DIGITS = 9;
const PREFIX_DIGITS = 3;
const TRUNK_LENGTH = LOCAL_DIGITS + 1;
const INTERNATIONAL_LENGTH = LOCAL_DIGITS + COUNTRY_CODE.length;

// Only digits, "+" and the usual separators. Matches "+254 712-345 678"; rejects "0712abc".
// https://regex101.com/?regex=%5E%5B%5Cd%5Cs%2B().-%5D*%24&testString=%2B254%20712-345%20678%0A0712abc
const ALLOWED_CHARS = /^[\d\s+().-]*$/;
// A Kenyan mobile without the leading 0: 9 digits starting 7 or 1. Matches "712345678"; rejects "612345678".
// https://regex101.com/?regex=%5E%5B17%5D%5Cd%7B8%7D%24&testString=712345678%0A612345678
const MOBILE_LOCAL = /^[17]\d{8}$/;
// Anything that isn't a digit, to strip separators. In "0712 345-678" it matches " " and "-"; "7" is kept.
// https://regex101.com/?regex=%5CD&flags=g&testString=0712%20345-678
const NON_DIGIT = /\D/g;

/** [first, last, network] ranges read from KENYA_PREFIXES, as the 3 digits after the 0. */
const RANGES: ReadonlyArray<readonly [number, number, KenyaNetwork]> = (Object.keys(KENYA_PREFIXES) as KenyaNetwork[])
  .flatMap((network) => KENYA_PREFIXES[network].map((range) => {
    const [from, to = from] = range.split("-").map((p) => Number(p));
    return [from, to, network] as const;
  }));

/** The 9 digits after the country code (7XXXXXXXX / 1XXXXXXXX), or null when it isn't a Kenyan mobile. */
export function kenyaLocal(phone: unknown): string | null {
  const raw = String(phone ?? "").trim();
  if (!raw || !ALLOWED_CHARS.test(raw)) return null;
  const digits = raw.replace(NON_DIGIT, "");
  let local: string;
  if (digits.length === INTERNATIONAL_LENGTH && digits.startsWith(COUNTRY_CODE)) local = digits.slice(COUNTRY_CODE.length);
  else if (digits.length === TRUNK_LENGTH && digits.startsWith("0")) local = digits.slice(1);
  else if (digits.length === LOCAL_DIGITS) local = digits;
  else return null;
  return MOBILE_LOCAL.test(local) ? local : null;
}

/** 254XXXXXXXXX, or null. Accepts 07…, 01…, 254…, +254… with spaces or dashes. */
export function normalizeKenyanPhone(phone: unknown): string | null {
  const local = kenyaLocal(phone);
  return local ? `${COUNTRY_CODE}${local}` : null;
}

/** The network the number was issued to, or null when invalid or the prefix is unknown. */
export function networkOf(phone: unknown): KenyaNetwork | null {
  const local = kenyaLocal(phone);
  if (!local) return null;
  const prefix = Number(local.slice(0, PREFIX_DIGITS));
  return RANGES.find(([from, to]) => prefix >= from && prefix <= to)?.[2] ?? null;
}

/** The prompt a number's prefix points to, or null (invalid, or no prompt for that network). */
export function providerByPrefix(phone: unknown): PromptProvider | null {
  const network = networkOf(phone);
  return network ? PROVIDER_OF_NETWORK[network] ?? null : null;
}

export type Detection =
  /** Nothing typed, or not yet a whole number: show nothing. */
  | { readonly kind: "empty" }
  /** A whole number that isn't a valid Kenyan mobile. */
  | { readonly kind: "invalid" }
  /** A valid number on a network with no prompt here (Telkom, Equitel, Faiba, unknown range). */
  | { readonly kind: "no-provider"; readonly msisdn: string; readonly network: KenyaNetwork | null }
  /** The prompt that reaches it (from the prefix, or the one chosen because the number moved). */
  | { readonly kind: "provider"; readonly msisdn: string; readonly network: KenyaNetwork | null; readonly provider: PromptProvider; readonly ported: boolean };

/** True while the digits are a beginning of a number still being typed ("0712 34"). */
function stillTyping(digits: string): boolean {
  if (digits.startsWith(COUNTRY_CODE)) return digits.length < INTERNATIONAL_LENGTH;
  if (digits.startsWith("0")) return digits.length < TRUNK_LENGTH;
  return digits.length < LOCAL_DIGITS;
}

/**
 * What a typed number means for a prompt. `movedTo` is the provider chosen because the number
 * moved network (ported); it is only used for a valid number.
 */
export function detectProvider(phone: unknown, movedTo?: PromptProvider | null): Detection {
  const raw = String(phone ?? "");
  const digits = raw.replace(NON_DIGIT, "");
  if (!digits) return { kind: "empty" };
  const msisdn = normalizeKenyanPhone(raw);
  if (!msisdn) return ALLOWED_CHARS.test(raw) && stillTyping(digits) ? { kind: "empty" } : { kind: "invalid" };
  const network = networkOf(msisdn);
  const byPrefix = providerByPrefix(msisdn);
  if (movedTo) return { kind: "provider", msisdn, network, provider: movedTo, ported: movedTo !== byPrefix };
  if (!byPrefix) return { kind: "no-provider", msisdn, network };
  return { kind: "provider", msisdn, network, provider: byPrefix, ported: false };
}

/**
 * Server check: may a prompt for `provider` go to this number? Returns a plain reason when not.
 * A number whose prefix points elsewhere needs `ported` (staff said the number moved network).
 */
export function promptRefusal(phone: unknown, provider: PromptProvider, ported: boolean): string | null {
  const msisdn = normalizeKenyanPhone(phone);
  if (!msisdn) return "Enter a Kenyan mobile number like 0712 345 678.";
  const byPrefix = providerByPrefix(msisdn);
  if (byPrefix === provider || ported) return null;
  if (byPrefix) {
    return `This looks like ${byPrefix === "airtel" ? "an Airtel" : "a Safaricom"} number, so it can't get a ${PROVIDER_NAMES[provider]} prompt. Use ${PROVIDER_NAMES[byPrefix]}, or mark the number as moved network.`;
  }
  const network = networkOf(msisdn);
  return `This ${network ? NETWORK_NAMES[network] : "number"} line can't get ${PROVIDER_NAMES[provider]} prompts. Take the payment manually or use another number.`;
}
