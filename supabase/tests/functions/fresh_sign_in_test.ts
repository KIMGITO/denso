// deno test supabase/tests/functions/fresh_sign_in_test.ts
import { assertEquals } from "jsr:@std/assert@1";
import { needsConfirm } from "../../functions/shared/freshSignIn.ts";

const NOW = 1_800_000_000_000;
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const token = (claims: Record<string, unknown>) => `${b64({ alg: "HS256" })}.${b64(claims)}.sig`;
const amr = (method: string, secondsAgo: number) => ({ method, timestamp: NOW / 1000 - secondsAgo });
const account = { provider: "email" };

Deno.test("an account holder pays without confirming only within 60 seconds of signing in", () => {
  assertEquals(needsConfirm(token({ amr: [amr("password", 59)] }), account, NOW), false);
  assertEquals(needsConfirm(token({ amr: [amr("password", 61)] }), account, NOW), true);
  assertEquals(needsConfirm(token({ amr: [amr("oauth", 5)] }), account, NOW), false);
  assertEquals(needsConfirm(token({ amr: [amr("otp", 5)] }), account, NOW), false);
});

Deno.test("a refreshed token is not a new sign-in", () => {
  assertEquals(needsConfirm(token({ amr: [amr("password", 3600), amr("token_refresh", 5)] }), account, NOW), true);
  assertEquals(needsConfirm(token({ amr: [amr("token_refresh", 5)] }), account, NOW), true);
});

Deno.test("a token that says nothing, or can't be read, needs confirming", () => {
  assertEquals(needsConfirm(token({}), account, NOW), true);
  assertEquals(needsConfirm("junk", account, NOW), true);
});

Deno.test("guests never confirm, and only the server can say who is a guest", () => {
  assertEquals(needsConfirm(token({ amr: [amr("otp", 3600)] }), { guest: true }, NOW), false);
  assertEquals(needsConfirm(token({ user_metadata: { guest: true }, amr: [amr("password", 3600)] }), account, NOW), true);
});
