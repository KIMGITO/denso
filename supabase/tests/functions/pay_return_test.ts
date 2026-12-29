// deno test -A supabase/tests/functions/pay_return_test.ts
// Where Paystack sends a person after paying Denso POS or pressing Cancel on its page.
import { assertEquals } from "jsr:@std/assert@1";
import { returnAddresses } from "../../functions/platform-pay/returnAddress.ts";

const ORIGIN = "https://app.denso.test";
const WEB = { place: "web", origin: ORIGIN, returnUrl: `${ORIGIN}/`, appUrl: ORIGIN };

Deno.test("web goes back to the address they left", () => {
  assertEquals(returnAddresses(WEB), { callback: `${ORIGIN}/?pay_back=done`, cancel: `${ORIGIN}/?pay_back=cancelled` });
});

Deno.test("web keeps the address's own values and drops the part after #", () => {
  assertEquals(returnAddresses({ ...WEB, returnUrl: `${ORIGIN}/x?tab=2#here` }).callback, `${ORIGIN}/x?tab=2&pay_back=done`);
});

Deno.test("a company's own app address goes back to itself", () => {
  const origin = "https://milk-app.denso.test";
  assertEquals(returnAddresses({ ...WEB, origin, returnUrl: `${origin}/` }).callback, `${origin}/?pay_back=done`);
});

Deno.test("phone and computer apps go through the return page", () => {
  for (const place of ["android", "desktop"]) {
    assertEquals(returnAddresses({ place, origin: "https://localhost", returnUrl: "https://localhost/", appUrl: ORIGIN }), {
      callback: `${ORIGIN}/pay-return?to=${place}&pay_back=done`, cancel: `${ORIGIN}/pay-return?to=${place}&pay_back=cancelled`,
    });
  }
});

Deno.test("an app with no address set gets no return", () => {
  assertEquals(returnAddresses({ ...WEB, place: "android", appUrl: null }), {});
  assertEquals(returnAddresses({ ...WEB, place: "android", appUrl: "not an address" }), {});
});

Deno.test("never to another site or another kind of address", () => {
  assertEquals(returnAddresses({ ...WEB, returnUrl: "https://evil.test/" }), {});
  assertEquals(returnAddresses({ ...WEB, origin: null }), {});
  assertEquals(returnAddresses({ ...WEB, origin: "tauri://localhost", returnUrl: "tauri://localhost/" }), {});
});

Deno.test("an older app keeps the return it had", () => {
  assertEquals(returnAddresses({ ...WEB, place: undefined }), { callback: `${ORIGIN}/` });
});
