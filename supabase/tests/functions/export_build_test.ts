// export-company (20261231027): CSV text and README of a full export.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { csvCell, readme, toCsv } from "../../functions/export-company/build.ts";

const SECRET = /(secret|password|passkey|token|api_key|apikey|private_key|pin_hash|^pin$|^otp|otp_|webhook_key|rider_key)/i;

Deno.test("CSV cells are quoted only when needed, objects as JSON", () => {
  assertEquals(csvCell(null), "");
  assertEquals(csvCell(12.5), "12.5");
  assertEquals(csvCell("Milk, 1L"), '"Milk, 1L"');
  assertEquals(csvCell('Say "hi"'), '"Say ""hi"""');
  assertEquals(csvCell({ a: 1 }), '"{""a"":1}"');
  assertEquals(csvCell("two\nlines"), '"two\nlines"');
});

Deno.test("secret columns never reach the file; kra_pin does", () => {
  const csv = toCsv([{ id: "1", name: "Carl", pin: "1234", kra_pin: "A00", invitation_token: "t" }], SECRET);
  assert(csv.startsWith("﻿id,name,kra_pin\r\n"), csv);
  assert(!csv.includes("1234") && !csv.includes(",t"), csv);
});

Deno.test("README lists the kinds with data and says when files were left out", () => {
  const text = readme({ company: "Mama Mboga", branches: ["Main"], exportedAt: "2026-12-10 09:00", files: 3, filesSkipped: 2,
    tables: [{ name: "products", rows: 4 }, { name: "quotes", rows: 0 }] });
  assert(text.includes("products.csv  4 records"));
  assert(!text.includes("quotes.csv"));
  assert(text.includes("2 uploaded files were too large"));
  assert(text.includes("Left out on purpose: passwords, PINs"));
});
