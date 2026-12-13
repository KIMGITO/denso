// The shop-auth actions, with every outside call behind Deps so tests can fake them.
import { GoogleClaims, looksLikeEmail, normaliseEmail, PASSWORD_MIN } from "../shared/shopperLogin.ts";

export interface Session { access_token: string; refresh_token: string }

export interface Deps {
  tenantKnown(shop: string): Promise<boolean>;
  find(shop: string, email: string): Promise<string | null>;
  findGoogle(shop: string, sub: string): Promise<string | null>;
  /** Makes the login (alias email) and returns its id; the database makes the account and map row. */
  createUser(a: { shop: string; email: string; password: string; confirmed: boolean; meta: Record<string, unknown>; guest?: boolean }): Promise<string>;
  isConfirmed(id: string): Promise<boolean>;
  confirm(id: string): Promise<void>;
  setPassword(id: string, password: string): Promise<boolean>;
  issueCode(id: string, kind: "signup" | "password_reset"): Promise<string | null>;
  checkCode(id: string, kind: "signup" | "password_reset", code: string, consume: boolean): Promise<boolean>;
  /** `firstName` greets the shopper as {{first_name}} when it is known (else the name's first word). */
  mail(kind: "shopper_code" | "shopper_reset", shop: string, to: string, code: string, name: string, firstName?: string): Promise<void>;
  signIn(id: string, password: string): Promise<Session | null>;
  sessionFor(id: string): Promise<Session>;
  verifyGoogle(credential: string, nonce: string): Promise<GoogleClaims>;
}

export interface Reply { success: boolean; error?: string; session?: Session }

export const WRONG_LOGIN = "That email or password is not right.";
const WRONG_CODE = "That code is not right, or it has expired. Request a new one.";
const OK: Reply = { success: true };

/** One space between words, trimmed, at most 100 characters (the website's cleanName). */
const tidy = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, 100);

/**
 * A person's name as first name (required) and last name (optional), with the full name as
 * "First Last". Parts given win; otherwise the full name is split the way the database does
 * (20261231018_first_last_names.sql): first word = first name, the rest = last name.
 */
export function nameFields(first: unknown, last: unknown, full: unknown): { first_name: string; last_name: string; name: string } {
  let f = tidy(first);
  let l = tidy(last);
  if (!f) {
    const whole = tidy(full);
    const i = whole.indexOf(" ");
    f = i < 0 ? whole : whole.slice(0, i);
    l = i < 0 ? "" : whole.slice(i + 1);
  }
  return { first_name: f, last_name: l, name: [f, l].filter(Boolean).join(" ").slice(0, 100) };
}

export async function run(body: Record<string, unknown>, d: Deps): Promise<Reply> {
  const shop = String(body.shop ?? "").trim().toLowerCase();
  const email = normaliseEmail(String(body.email ?? ""));
  const password = String(body.password ?? "");
  if (!shop || !(await d.tenantKnown(shop))) return { success: false, error: "This shop is not available." };

  switch (body.action) {
    // Buying without an account (owner, 2026-12-13): a login of its own that only this browser holds,
    // with no password anyone knows. The email is kept for order emails only, never as the login's
    // real_email, so it can still sign up later.
    case "guest": {
      const names = nameFields(body.first_name, body.last_name, "");
      const phone = String(body.phone ?? "").trim();
      const digits = phone.replace(/\D/g, "").length;
      if (!names.first_name) return { success: false, error: "Please enter your first name." };
      if (digits < 9 || digits > 15) return { success: false, error: "Please enter a valid phone number, like 0712 345 678." };
      if (email && !looksLikeEmail(email)) return { success: false, error: "Please enter a valid email address." };
      const id = await d.createUser({
        shop, email: "", password: crypto.randomUUID() + crypto.randomUUID(), confirmed: true, guest: true,
        meta: { ...names, customer_phone: phone, account_type: "customer", offers: body.offers === true, shop_slug: shop, guest_email: email },
      });
      return { success: true, session: await d.sessionFor(id) };
    }
    case "signup": {
      if (!looksLikeEmail(email)) return { success: false, error: "Please enter a valid email address." };
      if (password.length < PASSWORD_MIN) return { success: false, error: `Your password needs at least ${PASSWORD_MIN} characters.` };
      const names = nameFields(body.first_name, body.last_name, body.name);
      const name = names.name;
      const existing = await d.find(shop, email);
      // Same reply whether or not the email is already registered here. A login that was never
      // confirmed gets a fresh code and the newest password (the code only reaches the inbox owner).
      if (existing) {
        if (!(await d.isConfirmed(existing)) && (await d.setPassword(existing, password))) {
          const again = await d.issueCode(existing, "signup");
          if (again) await d.mail("shopper_code", shop, email, again, name, names.first_name);
        }
        return OK;
      }
      const id = await d.createUser({
        shop, email, password, confirmed: false,
        meta: { ...names, customer_phone: String(body.phone ?? ""), account_type: "customer", offers: body.offers === true, shop_slug: shop, real_email: email },
      });
      const code = await d.issueCode(id, "signup");
      if (code) await d.mail("shopper_code", shop, email, code, name, names.first_name);
      return OK;
    }
    case "confirm": {
      const id = await d.find(shop, email);
      if (!id || !(await d.checkCode(id, "signup", String(body.code ?? ""), true))) return { success: false, error: WRONG_CODE };
      await d.confirm(id);
      const session = await d.signIn(id, password);
      return session ? { success: true, session } : OK;
    }
    case "signin": {
      const id = await d.find(shop, email);
      const session = id && (await d.isConfirmed(id)) ? await d.signIn(id, password) : null;
      return session ? { success: true, session } : { success: false, error: WRONG_LOGIN };
    }
    case "reset_send": {
      const id = await d.find(shop, email);
      if (id) {
        const code = await d.issueCode(id, "password_reset");
        if (code) await d.mail("shopper_reset", shop, email, code, "");
      }
      return OK;
    }
    case "reset": {
      if (password.length < PASSWORD_MIN) return { success: false, error: `Your password needs at least ${PASSWORD_MIN} characters.` };
      const id = await d.find(shop, email);
      if (!id || !(await d.checkCode(id, "password_reset", String(body.code ?? ""), false))) return { success: false, error: WRONG_CODE };
      if (!(await d.setPassword(id, password))) return { success: false, error: "This password could not be used. Please choose a different one." };
      await d.checkCode(id, "password_reset", String(body.code ?? ""), true);
      await d.confirm(id);
      const session = await d.signIn(id, password);
      return session ? { success: true, session } : OK;
    }
    // Confirming it's you before a payment: Google must prove the account that is signed in. Nothing
    // is made or changed, unlike a normal Google sign-in.
    case "reauth_google": {
      let claims: GoogleClaims;
      try {
        claims = await d.verifyGoogle(String(body.credential ?? ""), String(body.nonce ?? ""));
      } catch {
        return { success: false, error: "Google sign-in failed. Please try again." };
      }
      const expected = String(body.user_id ?? "");
      const id = (await d.findGoogle(shop, claims.sub)) ?? (await d.find(shop, claims.email));
      if (!expected || id !== expected) return { success: false, error: "That's a different account. Use the one you're signed in with." };
      return { success: true, session: await d.sessionFor(id) };
    }
    case "google": {
      let claims: GoogleClaims;
      try {
        claims = await d.verifyGoogle(String(body.credential ?? ""), String(body.nonce ?? ""));
      } catch {
        return { success: false, error: "Google sign-in failed. Please try again." };
      }
      let id = await d.findGoogle(shop, claims.sub);
      if (!id) {
        // An email/password login with the same verified email at THIS company is the same person.
        id = await d.find(shop, claims.email);
        // Google has proven the inbox. A login nobody confirmed may have been made by someone else
        // with a password of their choosing: confirm it and replace that password.
        if (id && !(await d.isConfirmed(id))) {
          await d.setPassword(id, crypto.randomUUID() + crypto.randomUUID());
          await d.confirm(id);
        }
      }
      if (!id) {
        id = await d.createUser({
          shop, email: claims.email, password: crypto.randomUUID() + crypto.randomUUID(), confirmed: true,
          meta: { ...nameFields(claims.given_name, claims.family_name, claims.name), customer_phone: String(body.phone ?? ""), account_type: "customer", shop_slug: shop, real_email: claims.email, google_sub: claims.sub },
        });
      }
      return { success: true, session: await d.sessionFor(id) };
    }
    default:
      return { success: false, error: "Invalid request." };
  }
}
