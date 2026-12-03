// Values and shapes the website-domain modules share.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

export type Db = SupabaseClient;

export const HTTP_OK = 200;
export const HTTP_ACCEPTED = 202;
export const HTTP_REDIRECT_FIRST = 301;
export const HTTP_REDIRECT_LAST = 308;
export const HTTP_BAD_REQUEST = 400;
export const HTTP_UNAUTHORIZED = 401;
export const HTTP_FORBIDDEN = 403;
export const HTTP_NOT_FOUND = 404;
export const HTTP_NOT_ALLOWED = 405;
export const HTTP_CONFLICT = 409;
export const HTTP_UNPROCESSABLE = 422;
export const HTTP_TOO_MANY = 429;
export const HTTP_SERVER_ERROR = 500;
export const HTTP_BAD_GATEWAY = 502;
export const HTTP_UNAVAILABLE = 503;

/** One outside call (Cloudflare, Resend, IndexNow, the shop's own pages) waits at most this long. */
export const FETCH_TIMEOUT_MS = 10000;
/** The nightly check looks at this many addresses (and as many sending domains) per run. */
export const RECHECK_BATCH = 200;

/** Runs `work` on each item one after another (outside APIs are called one at a time). */
export async function inTurn<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  return items.reduce<Promise<R[]>>(async (done, item) => [...(await done), await work(item)], Promise.resolve([]));
}

export interface DnsRecord {
  type: "CNAME" | "TXT";
  name: string;
  value: string;
}

/** A custom hostname as Cloudflare for SaaS describes it (only the fields used here). */
export interface CfHostname {
  id: string;
  status?: string;
  verification_errors?: string[];
  ownership_verification?: { name?: string; value?: string };
  ssl?: {
    status?: string;
    validation_records?: { txt_name?: string; txt_value?: string }[];
    validation_errors?: { message?: string }[];
  };
}

/** A Resend domain record, as Resend gives it. */
export interface ResendRecord {
  record?: string;
  type?: string;
  name?: string;
  value?: string;
  status?: string;
  priority?: number | null;
}

export interface ResendDomain {
  id: string;
  status: string;
  records?: ResendRecord[];
}

/** website_address_info, the parts this function reads. */
export interface AddressInfo {
  home: string | null;
  domain_target: string | null;
  indexnow_key: string;
}
