import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { sesRecords, sesStatus } from "./ses.ts";

Deno.test("SES states become the app's domain statuses", () => {
  assertEquals(sesStatus("SUCCESS"), "verified");
  assertEquals(sesStatus("PENDING"), "pending");
  assertEquals(sesStatus("NOT_STARTED"), "pending");
  assertEquals(sesStatus("FAILED"), "failed");
  assertEquals(sesStatus("TEMPORARY_FAILURE"), "temporary_failure");
});

Deno.test("records: three DKIM CNAMEs, then MAIL FROM MX and SPF", () => {
  const r = sesRecords(["a", "b", "c"], "PENDING", "PENDING");
  assertEquals(r.length, 5);
  assertEquals(r[0], { record: "DKIM", type: "CNAME", name: "a._domainkey", value: "a.dkim.amazonses.com", status: "pending" });
  assertEquals(r[3].type, "MX");
  assertEquals(r[3].name, "bounce");
  assertEquals(r[4].value, "v=spf1 include:amazonses.com ~all");
  assertEquals(sesRecords(["a"], "SUCCESS", "SUCCESS")[1].status, "verified");
});
