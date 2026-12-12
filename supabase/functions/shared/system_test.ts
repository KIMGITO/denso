import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { isTestSystemUrl, TEST_PROJECT_REF } from "./system.ts";

Deno.test("test project and local Supabase count as test", () => {
  assertEquals(isTestSystemUrl(`https://${TEST_PROJECT_REF}.supabase.co`), true);
  assertEquals(isTestSystemUrl("http://kong:8000"), true);
  assertEquals(isTestSystemUrl("http://127.0.0.1:54321"), true);
});

Deno.test("live and anything unclear count as live", () => {
  assertEquals(isTestSystemUrl("https://eotlehntswllsvzhtioy.supabase.co"), false);
  assertEquals(isTestSystemUrl(`https://${TEST_PROJECT_REF}.supabase.co.evil.example`), false);
  assertEquals(isTestSystemUrl(""), false);
  assertEquals(isTestSystemUrl("not a url"), false);
});
