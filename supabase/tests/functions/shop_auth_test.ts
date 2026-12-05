// deno test supabase/tests/functions/shop_auth_test.ts
import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import { aliasEmail, GoogleKey, looksLikeEmail, normaliseEmail, sha256Hex, verifyGoogleIdToken } from "../../functions/shared/shopperLogin.ts";
import { Deps, run, WRONG_LOGIN } from "../../functions/shop-auth/logic.ts";

Deno.test("alias email holds nothing about the shopper", () => {
  const a = aliasEmail("abc", "shoppers.invalid");
  assertEquals(a, "shopper-abc@shoppers.invalid");
});
Deno.test("emails are normalised and checked", () => {
  assertEquals(normaliseEmail("  A@X.test "), "a@x.test");
  assert(looksLikeEmail("a@x.test"));
  assert(!looksLikeEmail("a@b"));
  assert(!looksLikeEmail("a b@x.test"));
});

// A fake world: logins per "shop|email".
function world() {
  const logins = new Map<string, string>(); const pw = new Map<string, string>(); const confirmed = new Set<string>();
  const sent: string[] = []; const codes = new Map<string, string>(); let n = 0;
  const d: Deps = {
    tenantKnown: async (s) => s !== "nope",
    find: async (s, e) => logins.get(`${s}|${e}`) ?? null,
    findGoogle: async () => null,
    createUser: async (a) => { const id = `u${++n}`; logins.set(`${a.shop}|${a.email}`, id); pw.set(id, a.password); if (a.confirmed) confirmed.add(id); return id; },
    isConfirmed: async (id) => confirmed.has(id),
    confirm: async (id) => { confirmed.add(id); },
    setPassword: async (id, p) => { pw.set(id, p); return true; },
    issueCode: async (id) => { codes.set(id, "123456"); return "123456"; },
    checkCode: async (id, _k, c) => codes.get(id) === c,
    mail: async (_k, shop, to) => { sent.push(`${shop}|${to}`); },
    signIn: async (id, p) => (pw.get(id) === p ? { access_token: id, refresh_token: "r" } : null),
    sessionFor: async (id) => ({ access_token: id, refresh_token: "r" }),
    verifyGoogle: async () => ({ sub: "s", email: "g@x.test" }),
  };
  return { d, logins, sent, confirmed };
}
const signup = (shop: string, email: string, password: string) => ({ action: "signup", shop, email, password, name: "N", phone: "0712345678" });

Deno.test("same email at two companies keeps two passwords", async () => {
  const w = world();
  await run(signup("acme", "a@x.test", "password-one"), w.d);
  await run(signup("other", "a@x.test", "password-two"), w.d);
  await run({ action: "confirm", shop: "acme", email: "a@x.test", code: "123456" }, w.d);
  await run({ action: "confirm", shop: "other", email: "a@x.test", code: "123456" }, w.d);
  assertEquals((await run({ action: "signin", shop: "acme", email: "a@x.test", password: "password-one" }, w.d)).success, true);
  assertEquals((await run({ action: "signin", shop: "acme", email: "a@x.test", password: "password-two" }, w.d)).success, false);
  assertEquals((await run({ action: "signin", shop: "other", email: "a@x.test", password: "password-two" }, w.d)).success, true);
});
Deno.test("changing a password at one company leaves the other working", async () => {
  const w = world();
  await run(signup("acme", "a@x.test", "password-one"), w.d);
  await run(signup("other", "a@x.test", "password-two"), w.d);
  await run({ action: "confirm", shop: "acme", email: "a@x.test", code: "123456" }, w.d);
  await run({ action: "confirm", shop: "other", email: "a@x.test", code: "123456" }, w.d);
  await run({ action: "reset_send", shop: "acme", email: "a@x.test" }, w.d);
  const r = await run({ action: "reset", shop: "acme", email: "a@x.test", code: "123456", password: "brand-new-pass" }, w.d);
  assertEquals(r.success, true);
  assertEquals((await run({ action: "signin", shop: "other", email: "a@x.test", password: "password-two" }, w.d)).success, true);
});
Deno.test("unknown email and wrong password give identical answers", async () => {
  const w = world();
  await run(signup("acme", "a@x.test", "password-one"), w.d);
  await run({ action: "confirm", shop: "acme", email: "a@x.test", code: "123456" }, w.d);
  const wrong = await run({ action: "signin", shop: "acme", email: "a@x.test", password: "nope-nope-1" }, w.d);
  const unknown = await run({ action: "signin", shop: "acme", email: "who@x.test", password: "nope-nope-1" }, w.d);
  assertEquals(JSON.stringify(wrong), JSON.stringify(unknown));
  assertEquals(wrong.error, WRONG_LOGIN);
});
Deno.test("signing up with an existing email answers the same and makes no second login", async () => {
  const w = world();
  const first = await run(signup("acme", "a@x.test", "password-one"), w.d);
  const again = await run(signup("acme", "A@x.test ", "other-password"), w.d);
  assertEquals(JSON.stringify(first), JSON.stringify(again));
  assertEquals(w.logins.size, 1);
});
Deno.test("an unconfirmed login cannot sign in", async () => {
  const w = world();
  await run(signup("acme", "a@x.test", "password-one"), w.d);
  assertEquals((await run({ action: "signin", shop: "acme", email: "a@x.test", password: "password-one" }, w.d)).success, false);
});

// Google: a locally signed token with injected keys.
async function token(over: Record<string, unknown> = {}, tamper = false) {
  const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
  const b = (o: unknown) => btoa(typeof o === "string" ? o : JSON.stringify(o)).split("+").join("-").split("/").join("_").split("=").join("");
  const claims = { iss: "https://accounts.google.com", aud: "client-1", exp: 2_000_000_000, nonce: await sha256Hex("raw"), email: "G@X.test", email_verified: true, sub: "sub-1", ...over };
  const head = b({ alg: "RS256", kid: "k1" });
  const body = b(claims);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(`${head}.${body}`)));
  let s = b(String.fromCharCode(...sig));
  if (tamper) s = s.slice(0, -4) + "AAAA";
  return { jwt: `${head}.${body}.${s}`, keys: [{ kid: "k1", kty: "RSA", n: jwk.n!, e: jwk.e! }] as GoogleKey[] };
}
const o = (keys: GoogleKey[], x: Record<string, unknown> = {}) => ({ audience: "client-1", nonce: "raw", now: 1_900_000_000_000, keys, ...x });

Deno.test("a valid Google token returns the claims", async () => {
  const t = await token();
  assertEquals((await verifyGoogleIdToken(t.jwt, o(t.keys))).email, "g@x.test");
});
Deno.test("Google tokens that are wrong are refused", async () => {
  const good = await token();
  await assertRejects(() => verifyGoogleIdToken(good.jwt, o(good.keys, { audience: "client-2" })));
  await assertRejects(() => verifyGoogleIdToken(good.jwt, o(good.keys, { nonce: "other" })));
  await assertRejects(() => verifyGoogleIdToken(good.jwt, o(good.keys, { now: 2_100_000_000_000 })));
  const unverified = await token({ email_verified: false });
  await assertRejects(() => verifyGoogleIdToken(unverified.jwt, o(unverified.keys)));
  const bad = await token({}, true);
  await assertRejects(() => verifyGoogleIdToken(bad.jwt, o(bad.keys)));
});

Deno.test("signing up again before confirming sends a fresh code, and the latest password wins", async () => {
  const w = world();
  await run(signup("acme", "a@x.test", "password-one"), w.d);
  await run(signup("acme", "a@x.test", "password-two"), w.d);
  assertEquals(w.sent.length, 2);
  assertEquals(w.logins.size, 1);
  await run({ action: "confirm", shop: "acme", email: "a@x.test", code: "123456", password: "password-two" }, w.d);
  assertEquals((await run({ action: "signin", shop: "acme", email: "a@x.test", password: "password-two" }, w.d)).success, true);
  assertEquals((await run({ action: "signin", shop: "acme", email: "a@x.test", password: "password-one" }, w.d)).success, false);
});
Deno.test("Google sign-in on an unconfirmed email login confirms it and drops the password someone else set", async () => {
  const w = world();
  await run(signup("acme", "g@x.test", "attacker-pass"), w.d); // never confirmed
  const r = await run({ action: "google", shop: "acme", credential: "t", nonce: "n" }, w.d);
  assertEquals(r.success, true);
  assert(w.confirmed.has(w.logins.get("acme|g@x.test")!));
  assertEquals((await run({ action: "signin", shop: "acme", email: "g@x.test", password: "attacker-pass" }, w.d)).success, false);
});
