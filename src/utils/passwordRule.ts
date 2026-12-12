// src/utils/passwordRule.ts
// Same rule as the live Supabase Auth settings (Authentication → Policies → Password):
// at least 8 characters, with a lowercase letter, an uppercase letter and a digit.
// If that setting changes, change this too, or sign-up fails with a password error.

export const PASSWORD_HINT = "8+ characters, with a capital, a small letter and a number";

/** Returns what is wrong with the password, or null when it meets the rule. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password needs a capital letter, a small letter and a number.";
  }
  return null;
}

// "Type it again": the second password box on every form that makes an account. The website's
// sign-up forms use these too (website/src/pages/AuthForms.tsx).

export const PASSWORDS_DIFFER = "The two passwords are not the same.";

/** True once something is typed in the second box and it is not the same (marks the box while typing). */
export function passwordsDiffer(password: string, again: string): boolean {
  return again !== "" && again !== password;
}

/** Returns what is wrong with the second password box, or null when both are the same. */
export function confirmProblem(password: string, again: string): string | null {
  if (!again) return "Type your password again to confirm it.";
  return passwordsDiffer(password, again) ? PASSWORDS_DIFFER : null;
}
