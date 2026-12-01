// {{variables}} in email text. Every email knows COMMON_VARIABLES; each kind adds its own
// (email_kinds.variables in 20261223001; a test checks both lists agree). A name the kind doesn't
// know, or one with no value for this email, stops the email: it is never sent with a raw {{...}}.

/** Same list as fn_email_common_vars() in the database. */
export const COMMON_VARIABLES = ["first_name", "recipient_name", "business_name", "business_phone", "business_email", "platform_name"] as const;

export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemplateError";
  }
}

// A placeholder: matches "{{ first_name }}" and "{{amount}}", not "{first_name}".
// https://regex101.com/?regex=%5C%7B%5C%7B%5Cs*(%5B%5E%7D%5D*%3F)%5Cs*%5C%7D%5C%7D&testString=Hello%20%7B%7B%20first_name%20%7D%7D
const PLACEHOLDER = /\{\{\s*([^}]*?)\s*\}\}/g;

/** Names used in a text, e.g. ["first_name"] for "Hello {{first_name}}". */
export function usedVariables(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1]);
}

/** Fills the placeholders, or throws a TemplateError naming the first one it can't fill. */
export function fill(text: string, values: Readonly<Record<string, string>>, known: ReadonlyArray<string>): string {
  const unknown = usedVariables(text).find((name) => !known.includes(name));
  if (unknown !== undefined) throw new TemplateError(`Unknown variable {{${unknown}}}.`);
  const empty = usedVariables(text).find((name) => !(values[name] ?? "").trim());
  if (empty !== undefined) throw new TemplateError(`{{${empty}}} has no value for this email.`);
  const out = text.replace(PLACEHOLDER, (_, name: string) => values[name]);
  // Anything that still looks like a placeholder (e.g. "{{" left by a typo) is refused too.
  if (out.includes("{{") || out.includes("}}")) throw new TemplateError("The text has an unfinished {{ }}.");
  return out;
}
