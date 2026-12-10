// deno test --allow-env --allow-read --no-config supabase/tests/functions/receiving_check_test.ts
// Own-domain receiving (20261231030): the MX check decides "receiving" only when the domain's mail
// really goes to the receiving host, and says what else it found so the app can warn.
import { assertEquals } from "jsr:@std/assert@1";
import { mxHosts, receivingState } from "../../functions/website-domain/receiving.ts";

Deno.test("mxHosts reads a DNS-over-HTTPS answer, lower-cased, no trailing dot, best first", () => {
  assertEquals(mxHosts({ Answer: [{ type: 15, data: "20 ALT.Mail.Example." }, { type: 15, data: "10 mx.mail.example." }, { type: 5, data: "x." }] }),
    ["mx.mail.example", "alt.mail.example"]);
  assertEquals(mxHosts({}), []);
});

Deno.test("receiving only when the receiving host is among the MX records", () => {
  assertEquals(receivingState(["inbound.test"], "inbound.test."), { status: "receiving", existing: [] });
  assertEquals(receivingState(["aspmx.l.google.com", "inbound.test"], "inbound.test"), { status: "receiving", existing: [] });
});

Deno.test("another mail host: waiting, and it is named so the app can warn", () => {
  assertEquals(receivingState(["aspmx.l.google.com"], "inbound.test"), { status: "waiting", existing: ["aspmx.l.google.com"] });
});

Deno.test("no MX at all: waiting, nothing existing", () => {
  assertEquals(receivingState([], "inbound.test"), { status: "waiting", existing: [] });
});
