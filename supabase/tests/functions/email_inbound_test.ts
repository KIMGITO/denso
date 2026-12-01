// deno test --allow-env --allow-read --no-config supabase/tests/functions/email_inbound_test.ts
// Received mail (email-webhook/inbound.ts): sender names and addresses, headers in either shape
// Resend sends, and the message ids that thread a conversation.
import { assertEquals } from "jsr:@std/assert@1";
import { header, messageIds, parseAddress } from "../../functions/email-webhook/inbound.ts";

Deno.test("sender name and address, lower-case", () => {
  assertEquals(parseAddress('"Mary W" <Mary@Shop.TEST>'), { address: "mary@shop.test", name: "Mary W" });
  assertEquals(parseAddress("Orders+abc@In.test"), { address: "orders+abc@in.test", name: "" });
});

Deno.test("headers as an object or a list, any case", () => {
  assertEquals(header({ "In-Reply-To": "<a@x>" }, "in-reply-to"), "<a@x>");
  assertEquals(header([{ name: "Auto-Submitted", value: "auto-replied" }], "auto-submitted"), "auto-replied");
  assertEquals(header(null, "references"), undefined);
});

Deno.test("message ids from References", () => {
  assertEquals(messageIds("<a@x>\r\n <b@y>"), ["<a@x>", "<b@y>"]);
  assertEquals(messageIds(undefined), []);
});
