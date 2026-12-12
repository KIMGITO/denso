// deno test supabase/tests/functions/staff_auth_test.ts
// Google sign-in for the staff app (staff-auth). Rules: docs/adr/0001-google-sign-in-staff-app.md.
import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import { GoogleClaims, GoogleKey, sha256Hex, verifyGoogleIdToken } from "../../functions/shared/shopperLogin.ts";
import { Account, CUSTOMER_ACCOUNT, Deps, GOOGLE_FAILED, isLoopback, run, TOO_MANY } from "../../functions/staff-auth/logic.ts";

const PKCE_MIN = 43;
const VERIFIER = "v".repeat(PKCE_MIN);
const TEST_KEY_BITS = 3072;
const EXPIRES_S = 2_000_000_000;
const NOW_MS = 1_900_000_000_000;

/** A fake world: accounts by email, their passwords, and what finish() was told. */
function world(start: Record<string, Partial<Account> & { password?: string }> = {}) {
  const accounts = new Map<string, Account>();
  const passwords = new Map<string, string>();
  Object.entries(start).forEach(([email, a], i) => {
    const id = `old${i}`;
    accounts.set(email, { id, verified: !!a.verified, customer: !!a.customer });
    if (a.password) passwords.set(id, a.password);
  });
  const finished: Array<{ id: string; sub: string; scrub: boolean }> = [];
  const created: Array<{ email: string; meta: Record<string, unknown> }> = [];
  const exchanged: string[] = [];
  let claims: GoogleClaims = { sub: "sub-1", email: "g@x.test", given_name: "Jane", family_name: "Kamau", name: "Jane Kamau" };
  let allowed = true;
  let passwordWorks = true;
  const d: Deps = {
    verifyGoogle: async (credential) => {
      if (credential !== "good-token") throw new Error("bad");
      return claims;
    },
    exchangeCode: async ({ code }) => {
      exchanged.push(code);
      if (code !== "good-code") throw new Error("bad code");
      return "good-token";
    },
    emailAllowed: async () => allowed,
    find: async (email) => accounts.get(email) ?? null,
    createUser: async ({ email, password, meta }) => {
      const id = `new${created.length}`;
      created.push({ email, meta });
      accounts.set(email, { id, verified: false, customer: false });
      passwords.set(id, password);
      return id;
    },
    setPassword: async (id, p) => {
      if (!passwordWorks) return false;
      passwords.set(id, p);
      return true;
    },
    finish: async (id, sub, scrub) => {
      finished.push({ id, sub, scrub });
    },
    sessionFor: async (id) => ({ access_token: id, refresh_token: "r" }),
  };
  return {
    d, accounts, passwords, finished, created, exchanged,
    setClaims: (c: GoogleClaims) => { claims = c; },
    setAllowed: (v: boolean) => { allowed = v; },
    breakPassword: () => { passwordWorks = false; },
  };
}
const google = { action: "google", credential: "good-token", nonce: "n" };

Deno.test("a new Google email makes one verified staff account and signs in", async () => {
  const w = world();
  const r = await run(google, w.d);
  assertEquals(r.success, true);
  assertEquals(r.isNew, true);
  assertEquals(r.session?.access_token, "new0");
  assertEquals(w.created.length, 1);
  assertEquals(w.created[0].email, "g@x.test");
  assertEquals([w.created[0].meta.first_name, w.created[0].meta.last_name, w.created[0].meta.signup_via], ["Jane", "Kamau", "google"]);
  assertEquals(w.finished, [{ id: "new0", sub: "sub-1", scrub: false }]);
});

Deno.test("a verified account with the same email is the same person: no second account, password kept", async () => {
  const w = world({ "g@x.test": { verified: true, password: "theirs" } });
  const r = await run(google, w.d);
  assertEquals([r.success, r.isNew, r.session?.access_token], [true, false, "old0"]);
  assertEquals(w.created.length, 0);
  assertEquals(w.passwords.get("old0"), "theirs");
  assertEquals(w.finished, [{ id: "old0", sub: "sub-1", scrub: false }]);
});

Deno.test("an unverified account is taken over: its unproven password is replaced and claims scrubbed", async () => {
  const w = world({ "g@x.test": { verified: false, password: "attacker-pass" } });
  const r = await run(google, w.d);
  assertEquals(r.success, true);
  assert(w.passwords.get("old0") !== "attacker-pass");
  assertEquals(w.finished, [{ id: "old0", sub: "sub-1", scrub: true }]);
});

Deno.test("if the unproven password can't be replaced, nobody is signed in", async () => {
  const w = world({ "g@x.test": { verified: false, password: "attacker-pass" } });
  w.breakPassword();
  const r = await run(google, w.d);
  assertEquals([r.success, r.error, r.session], [false, GOOGLE_FAILED, undefined]);
  assertEquals(w.finished.length, 0);
});

Deno.test("a customer login is refused in the staff app", async () => {
  const w = world({ "g@x.test": { verified: true, customer: true } });
  const r = await run(google, w.d);
  assertEquals([r.success, r.error], [false, CUSTOMER_ACCOUNT]);
  assertEquals(w.finished.length, 0);
});

Deno.test("a bad Google token, a bad action or too many tries sign nobody in", async () => {
  const w = world();
  assertEquals((await run({ ...google, credential: "forged" }, w.d)).error, GOOGLE_FAILED);
  assertEquals((await run({ action: "nope" }, w.d)).success, false);
  w.setAllowed(false);
  assertEquals((await run(google, w.d)).error, TOO_MANY);
  assertEquals(w.created.length, 0);
});

Deno.test("desktop: the code is swapped on the server, only for a 127.0.0.1 loopback address", async () => {
  const w = world();
  const body = { action: "google_code", code: "good-code", code_verifier: VERIFIER, redirect_uri: "http://127.0.0.1:53111/callback", nonce: "n" };
  assertEquals((await run(body, w.d)).success, true);
  assertEquals((await run({ ...body, redirect_uri: "https://evil.test/callback" }, w.d)).error, GOOGLE_FAILED);
  assertEquals((await run({ ...body, code_verifier: "short" }, w.d)).error, GOOGLE_FAILED);
  assertEquals((await run({ ...body, code: "bad-code" }, w.d)).error, GOOGLE_FAILED);
  assertEquals(w.exchanged, ["good-code", "bad-code"]);
});

Deno.test("loopback check", () => {
  assert(isLoopback("http://127.0.0.1:5000/cb"));
  assert(!isLoopback("http://127.0.0.1/cb"));
  assert(!isLoopback("https://127.0.0.1:5000/cb"));
  assert(!isLoopback("http://localhost:5000/cb"));
  assert(!isLoopback("http://u:p@127.0.0.1:5000/cb"));
  assert(!isLoopback("not a url"));
});

// The token check takes a list of client IDs (web, desktop; Android tokens carry the web ID).
async function token(aud: string) {
  const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: TEST_KEY_BITS, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
  const b = (o: unknown) => btoa(typeof o === "string" ? o : JSON.stringify(o)).split("+").join("-").split("/").join("_").split("=").join("");
  const claims = { iss: "https://accounts.google.com", aud, exp: EXPIRES_S, nonce: await sha256Hex("raw"), email: "g@x.test", email_verified: true, sub: "s" };
  const head = b({ alg: "RS256", kid: "k1" });
  const body = b(claims);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(`${head}.${body}`)));
  return { jwt: `${head}.${body}.${b(String.fromCharCode(...sig))}`, keys: [{ kid: "k1", kty: "RSA", n: jwk.n!, e: jwk.e! }] as GoogleKey[] };
}
Deno.test("Google token: any listed client ID is accepted, others and an empty list are refused", async () => {
  const t = await token("desktop-id");
  const o = (audience: string | string[]) => ({ audience, nonce: "raw", now: NOW_MS, keys: t.keys });
  assertEquals((await verifyGoogleIdToken(t.jwt, o(["web-id", "desktop-id"]))).sub, "s");
  await assertRejects(() => verifyGoogleIdToken(t.jwt, o(["web-id"])));
  await assertRejects(() => verifyGoogleIdToken(t.jwt, o([])));
  await assertRejects(() => verifyGoogleIdToken(t.jwt, o(["", ""])));
});
