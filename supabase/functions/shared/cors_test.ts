// Per-network rate-limit keys and wait text.
//   deno test supabase/functions/shared/cors_test.ts
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { clientIp, membershipFailure, permissionFailure, sessionRefusal, waitText } from "./cors.ts";

const req = (headers: Record<string, string>) => new Request("https://x.test", { headers });

Deno.test("cf-connecting-ip wins over everything", () => {
  assertEquals(clientIp(req({ "cf-connecting-ip": "41.90.12.7", "x-forwarded-for": "1.1.1.1" })), "41.90.12.7");
});

Deno.test("x-real-ip is never used (it can be a proxy on hosted Supabase)", () => {
  assertEquals(clientIp(req({ "x-real-ip": "41.90.12.7" })), "");
});

Deno.test("falls back to the first X-Forwarded-For entry", () => {
  assertEquals(clientIp(req({ "x-forwarded-for": "41.90.12.7, 41.90.12.7, 10.0.0.3" })), "41.90.12.7");
});

Deno.test("no header or a private address means unknown, never a shared bucket", () => {
  assertEquals(clientIp(req({})), "");
  assertEquals(clientIp(req({ "x-forwarded-for": "10.0.0.3" })), "");
  assertEquals(clientIp(req({ "cf-connecting-ip": "172.20.1.1" })), "");
  assertEquals(clientIp(req({ "cf-connecting-ip": "100.64.0.9" })), "");
  assertEquals(clientIp(req({ "cf-connecting-ip": "unknown" })), "");
});

Deno.test("IPv6 is keyed by its /64, so one phone can't dodge by changing its last bits", () => {
  assertEquals(clientIp(req({ "cf-connecting-ip": "2c0f:fe38:2101:abcd:1:2:3:4" })), "2c0f:fe38:2101:abcd::/64");
  assertEquals(clientIp(req({ "cf-connecting-ip": "2c0f:fe38:2101:abcd::9" })), "2c0f:fe38:2101:abcd::/64");
  assertEquals(clientIp(req({ "cf-connecting-ip": "2c0f:fe38::1" })), "2c0f:fe38:0:0::/64");
  assertEquals(clientIp(req({ "cf-connecting-ip": "::ffff:41.90.12.7" })), "41.90.12.7");
  assertEquals(clientIp(req({ "cf-connecting-ip": "fe80::1" })), "");
});

const WAIT_CASES: ReadonlyArray<[seconds: number, text: string]> = [
  [1, "1 second"],
  [45, "45 seconds"],
  [60, "1 minute"],
  [61, "2 minutes"],
  [3599, "60 minutes"],
  [7200, "about 2 hours"],
];

Deno.test("wait text reads naturally", () => {
  WAIT_CASES.forEach(([seconds, text]) => assertEquals(waitText(seconds), text));
});

Deno.test("a session the database refuses reads as signed out, not as a failed check", async () => {
  const res = permissionFailure({ code: "session_revoked" });
  assertEquals(res.status, 401);
  assertEquals((await res.json()).code, "session_revoked");
  assertEquals(permissionFailure({ code: "57014" }).status, 500);
});

Deno.test("sessionRefusal: only a refused or dead session is turned away", () => {
  assertEquals(sessionRefusal({ data: true, error: null }), null);
  assertEquals(sessionRefusal({ data: false, error: null })?.status, 401);
  assertEquals(sessionRefusal({ data: null, error: { code: "session_revoked" } })?.status, 401);
  // A server without the function, or a hiccup, must not stop a payment: getUser already passed.
  assertEquals(sessionRefusal({ data: null, error: { code: "PGRST202" } }), null);
});

Deno.test("the membership check reads a refused session as signed out too", async () => {
  const res = membershipFailure({ code: "session_revoked" });
  assertEquals(res.status, 401);
  assertEquals((await res.json()).code, "session_revoked");
  assertEquals((await membershipFailure({ code: "57014" }).json()).code, "MEMBERSHIP_CHECK_ERROR");
});
