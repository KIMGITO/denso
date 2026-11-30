// src/utils/fieldErrors.ts
// Which box a failed save belongs to. Database functions mark their errors with
// HINT 'field:<name>' (20261220001); a duplicate the database itself refused (unique or
// exclusion rule) is matched by the rule's name. Anything else is a message for the whole form.
import { toUserMessage } from './userError';

export interface FormError {
  /** The box to mark, or null for an error about the whole form. */
  readonly field: string | null;
  readonly message: string;
  /** Nothing reached the server: the same save can simply be tried again. */
  readonly offline: boolean;
}

interface DuplicateRule {
  /** Matches the database rule's name in the error text. */
  readonly rule: RegExp;
  readonly field: string;
  readonly said: string;
}

const DUPLICATE_RULES: readonly DuplicateRule[] = [
  // Matches "employees_business_phone_excl"; rejects "employees_phone".
  // https://regex101.com/?regex=employees_business_phone&testString=employees_business_phone_excl
  { rule: /employees_business_phone/, field: 'phone', said: 'This phone number is already used by someone on your team.' },
  // Matches "employees_business_employee_number_excl"; rejects "employee_number".
  // https://regex101.com/?regex=employees_business_employee_number&testString=employees_business_employee_number_excl
  { rule: /employees_business_employee_number/, field: 'employee_number', said: 'That employee number is already given to someone else.' },
  // Matches "business_memberships_business_id_user_id_key"; rejects "business_memberships_pkey".
  // https://regex101.com/?regex=business_memberships_business_id_user_id&testString=business_memberships_business_id_user_id_key
  { rule: /business_memberships_business_id_user_id/, field: 'email', said: 'They are already in this business.' },
  // Matches "invitations_invitation_token_key"; rejects "invitations_pkey".
  // https://regex101.com/?regex=invitations_invitation_token&testString=invitations_invitation_token_key
  { rule: /invitations_invitation_token/, field: 'email', said: 'That invitation already exists. Send a new code instead.' },
];

// The browser's words for "the request never arrived". Matches "TypeError: Failed to fetch",
// "Load failed", "Network request failed"; rejects "Failed to save".
// https://regex101.com/?regex=failed%20to%20fetch%7Cnetworkerror%7Cnetwork%20request%20failed%7Cload%20failed%7Cerr_internet%7Ctimed%3F%20%3Fout%7Cfetch%20failed&flags=i&testString=TypeError%3A%20Failed%20to%20fetch
const NETWORK = /failed to fetch|networkerror|network request failed|load failed|err_internet|timed? ?out|fetch failed/i;

// A field hint from the database. Matches "field:employee_number"; rejects "plan_limit", "field:".
// https://regex101.com/?regex=%5Efield%3A(%5Ba-z_%5D%2B)%24&testString=field%3Aemployee_number
const FIELD_HINT = /^field:([a-z_]+)$/;

const DUPLICATE_CODES: ReadonlySet<string> = new Set(['23505', '23P01']);

const OFFLINE_MESSAGE = "No connection, so nothing was saved. Your changes are still here: try again when you're back online.";
const DUPLICATE_MESSAGE = 'Something here is already in use. Check the details and try again.';

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

const isOffline = (message: string): boolean =>
  (typeof navigator !== 'undefined' && navigator.onLine === false) || NETWORK.test(message);

export function formErrorOf(err: unknown, fallback = "Couldn't save. Please try again."): FormError {
  const e = (typeof err === 'object' && err !== null ? err : {}) as Record<string, unknown>;
  const message = typeof err === 'string' ? err : textOf(e.message);
  const code = textOf(e.code);
  const hint = textOf(e.hint).trim();

  if (isOffline(message)) return { field: null, offline: true, message: OFFLINE_MESSAGE };

  const hinted = FIELD_HINT.exec(hint);
  if (hinted) return { field: hinted[1], offline: false, message: toUserMessage(err, fallback) };

  if (DUPLICATE_CODES.has(code)) {
    const text = `${message} ${textOf(e.details)}`;
    const match = DUPLICATE_RULES.find((r) => r.rule.test(text));
    return match
      ? { field: match.field, offline: false, message: match.said }
      : { field: null, offline: false, message: DUPLICATE_MESSAGE };
  }

  return { field: null, offline: false, message: toUserMessage(err, fallback) };
}
