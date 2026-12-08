// src/utils/personName.ts
// A person's name is a first name (required) and a last name (optional). The database keeps the
// full `name` as "First Last" (20261231018_first_last_names.sql, trg_aa_person_names), so screens
// that only show a name keep reading `name`. Forms edit the two parts.

export interface PersonName {
  firstName: string;
  lastName: string;
}

// /\s+/g matches any run of whitespace (spaces, tabs, newlines): "Mary   Ann" -> "Mary Ann";
// "Mary" has none and stays as it is. https://regex101.com/?regex=%5Cs%2B&flags=g&testString=Mary%20%20%20Ann
const tidy = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** "First Last" from the parts; the last name may be empty. */
export function joinName(firstName: string | null | undefined, lastName?: string | null): string {
  return [tidy(firstName), tidy(lastName)].filter(Boolean).join(' ');
}

/**
 * The parts of a stored person, using first_name/last_name when the row has them and splitting
 * the full name otherwise (first word / the rest), the same rule the database uses.
 */
export function nameParts(row: { first_name?: string | null; last_name?: string | null; name?: string | null } | null | undefined): PersonName {
  const first = tidy(row?.first_name);
  if (first) return { firstName: first, lastName: tidy(row?.last_name) };
  return splitName(row?.name);
}

/** Splits a full name: first word = first name, the rest = last name. */
export function splitName(full: string | null | undefined): PersonName {
  const t = tidy(full);
  const i = t.indexOf(' ');
  return i < 0 ? { firstName: t, lastName: '' } : { firstName: t.slice(0, i), lastName: t.slice(i + 1) };
}

/** Why the name can't be saved, or null. */
export function nameError(n: PersonName): string | null {
  return tidy(n.firstName) ? null : 'Enter the first name.';
}
