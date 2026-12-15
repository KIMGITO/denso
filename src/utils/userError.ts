// src/utils/userError.ts
// The one place that decides what an error looks like to a user.
// Raw database, network and runtime text must go through toUserMessage before reaching the UI.

import { refusalText } from "./maintenance";

export const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";

/** An error whose message was written for users and is safe to display as-is. */
export class AppError extends Error {
  /** `code`: the server's short reason (e.g. STK_REJECTED), when a screen acts on it. */
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = "AppError";
  }
}

const KNOWN_MESSAGES: Array<[RegExp, string]> = [
  [/invalid login credentials/i, "Incorrect email or password."],
  [/email not confirmed|email confirmation/i, "Please verify your email address to continue."],
  [/user already registered|already been registered/i, "This email already has an account. Sign in instead."],
  [/password should (contain|be)|weak.?password/i, "Password needs 8+ characters, with a capital letter, a small letter and a number."],
  [/rate limit|too many requests/i, "Too many attempts. Please wait a moment and try again."],
  [/failed to fetch|networkerror|network request failed|load failed|err_internet|timed? ?out/i, "We couldn't reach the server. Please check your connection and try again."],
  [/jwt|session (has )?expired|auth session missing|refresh token/i, "Your session has expired. Please log in again."],
  [/row-level security|permission denied|not authorized|do not have access/i, "You don't have permission to do that."],
];

/**
 * Supabase Auth's own limits, told apart so the person (and support) can see which one it was.
 * The email one is shared by the whole project, not per person: see docs/RATE_LIMITS.md.
 */
const HTTP_TOO_MANY = 429;
const AUTH_LIMIT_MESSAGES: Record<string, string> = {
  over_email_send_rate_limit:
    "Sign-ups are busy right now: too many sign-up emails went out in the last hour. Please try again in a few minutes.",
  over_request_rate_limit:
    'Too many attempts from here. Wait 5 minutes.',
};

/** A clear message for a Supabase Auth limit, or null when the error is something else. */
export function authLimitMessage(err: unknown): string | null {
  const e = (typeof err === "object" && err !== null ? err : {}) as { code?: unknown; message?: unknown; status?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  if (AUTH_LIMIT_MESSAGES[code]) return AUTH_LIMIT_MESSAGES[code];
  const message = typeof e.message === "string" ? e.message.toLowerCase() : "";
  if (message.includes("email rate limit")) return AUTH_LIMIT_MESSAGES.over_email_send_rate_limit;
  if (e.status === HTTP_TOO_MANY || message.includes("rate limit")) return AUTH_LIMIT_MESSAGES.over_request_rate_limit;
  return null;
}

const POSTGRES_CODE_MESSAGES: Record<string, string> = {
  "23505": "This record already exists.",
  "23503": "This record is linked to other data and can't be changed.",
  "23514": "Some of the values entered aren't valid.",
  "23502": "Please fill in all required fields.",
  "42501": "You don't have permission to do that.",
  PGRST301: "Your session has expired. Please log in again.",
  PGRST303: "Your session has expired. Please log in again.",
};

const TECHNICAL_TEXT =
  /\b(sql|syntax error|relation|column|constraint|violates|schema|postgres|pgrst|supabase|edge function|non-2xx|undefined|null|nan|is not a function|cannot read|unexpected token|json|stack|typeerror|referenceerror|exception|uuid|rpc|http \d{3}|status code|localhost|https?:\/\/)\b/i;

// Codes our RPCs use with RAISE ... USING ERRCODE for messages written for people.
const OWN_MESSAGE_CODES = new Set(["42501", "P0002", "22023", "23505", "23503", "53400", "53100", "40001", "55000"]);
// Wording only Postgres itself uses for those codes.
const POSTGRES_OWN_TEXT =
  /permission denied|row-level security|duplicate key|violates|could not serialize|deadlock|canceling statement|for (table|function|schema|sequence|relation)\b|invalid input|out of (memory|shared memory)|lock not available/i;

function looksTechnical(message: string): boolean {
  return message.length > 200 || TECHNICAL_TEXT.test(message);
}

// A database field hint. Matches "field:phone"; rejects "plan_limit" and "field:".
// https://regex101.com/?regex=%5Efield%3A%5Ba-z_%5D%2B%24&testString=field%3Aphone
const FIELD_HINT = /^field:[a-z_]+$/;
const MAX_FIELD_MESSAGE = 200;

/** Converts any thrown value into a message that is safe to show to a user. */
export function toUserMessage(err: unknown, fallback: string = GENERIC_ERROR_MESSAGE): string {
  if (err instanceof AppError) return err.message;

  const message = typeof err === "string" ? err : typeof (err as any)?.message === "string" ? (err as any).message : "";
  const code = typeof (err as any)?.code === "string" ? (err as any).code : "";
  const hint = typeof (err as any)?.hint === "string" ? (err as any).hint : "";

  // A save refused during a maintenance window (20261231026): say until when, never the raw text.
  const maintenance = refusalText(message);
  if (maintenance) return maintenance;

  // Plan limits and read-only mode: the database wrote these for the business owner.
  if (/^plan_/.test(hint) && message.trim()) return message;
  // Field checks (save_team_member and others): written for the person filling in the form,
  // e.g. "This phone number is already used by Carl on your team." (20261220001).
  if (FIELD_HINT.test(hint) && message.trim() && message.length <= MAX_FIELD_MESSAGE) return message;

  // Our own functions raise sentences for people with these codes too ("This sale is more than a
  // day old. Ask a manager...", code 42501). Show those as written; Postgres's own text for the
  // same codes ("permission denied for table x", "duplicate key value ...") still gets the
  // plain fallback below.
  if (OWN_MESSAGE_CODES.has(code) && message.trim() && !looksTechnical(message) && !POSTGRES_OWN_TEXT.test(message)) {
    return message;
  }

  if (POSTGRES_CODE_MESSAGES[code]) return POSTGRES_CODE_MESSAGES[code];

  for (const [pattern, friendly] of KNOWN_MESSAGES) {
    if (pattern.test(message)) return friendly;
  }

  if (!message.trim() || looksTechnical(message)) return fallback;

  // Other database codes are internal, except P0001: messages our own RPCs raise for users.
  if (code && code !== "P0001") return fallback;

  return message;
}
