// deno test --allow-env --allow-read --no-config supabase/tests/functions/email_render_test.ts
// The email design system: every kind renders an HTML and a plain-text part with no {{...}} left,
// the variables each template fills are exactly the ones the database lists (email_kinds), values
// are escaped, payment status is never overstated, branding follows platform vs business, and
// document PDFs are made.
import { assert, assertEquals, assertStringIncludes, assertThrows } from "jsr:@std/assert@1";
import { renderEmail, type RenderInput, TEMPLATES } from "../../functions/shared/email/render.ts";
import { documentFilename, documentPdf } from "../../functions/shared/email/pdf.ts";
import { COMMON_VARIABLES, TemplateError } from "../../functions/shared/email/variables.ts";
import { accentFor, contrast } from "../../functions/shared/email/theme.ts";
import type { Doc, Payload } from "../../functions/shared/email/types.ts";
import SAMPLES from "../../functions/shared/email/samples.json" with { type: "json" };

// The registry: 20261223001, plus the inbox replies of 20261223002 and the company emails of
// 20261227001 (which also re-registers subscription_suspended; the later row wins, as in the DB).
const MIGRATIONS = ["20261223001_email_system.sql", "20261223002_email_inbox.sql", "20261227001_company_archive.sql", "20261231003_shopper_logins.sql", "20261231012_platform_paystack_payments.sql", "20261231013_checkout_before_setup.sql", "20261231016_create_company_then_pay.sql", "20261231026_maintenance_windows.sql", "20261231027_data_exports.sql", "20261231029_backup_failure_emails.sql", "20261231035_platform_admin_owner_invites.sql", "20261231037_subscription_renewals.sql", "20261231042_clear_billing.sql", "20261231046_compose_email.sql", "20261231088_cart_and_stock_alerts.sql"];
const sql = (await Promise.all(MIGRATIONS.map((f) => Deno.readTextFile(new URL(`../../migrations/${f}`, import.meta.url))))).join("\n");
// One registry row: kind, ..., identity, ..., variables '{a,b}', sort.
// https://regex101.com/?regex=%5E%20%5C(%27(%5Ba-z_%5D%2B)%27&flags=gm&testString=%20(%27invitation%27%2C%20%27team%27
const ROW = /^ \('([a-z_]+)', '[a-z]+', '(platform|business)',.*'\{([a-z_,]*)\}', \d+\),?$/gm;
const DB = [...new Map([...sql.matchAll(ROW)].map((m) =>
  [m[1], { kind: m[1], identity: m[2] as "platform" | "business", vars: m[3] ? m[3].split(",") : [] }])).values()];
// fn_email_common_vars' list: matches "ARRAY['first_name', 'platform_name']::text[]".
// https://regex101.com/?regex=ARRAY%5C%5B%27(%5B%5E%5C%5D%5D%2B)%27%5C%5D%3A%3Atext%5C%5B%5C%5D&testString=ARRAY%5B%27a%27%2C%20%27b%27%5D%3A%3Atext%5B%5D
const COMMON_SQL = /ARRAY\['([^\]]+)'\]::text\[\]/.exec(sql)?.[1].split("', '") ?? [];

/** Rough floors: enough kinds read, a real subject, a real text part, a real PDF. */
const MIN_KINDS = 40;
const MIN_SUBJECT = 3;
const MIN_TEXT = 40;
const SHOWN = 80;
const PDF_MAGIC_LENGTH = 5;
const MIN_PDF_BYTES = 1000;
const LONG_DOC_LINES = 120;
const LINE_PRICE = 10;
const MIN_LONG_PDF_BYTES = 2000;
const AA_TEXT = 4.5;

const LINKS = {
  site: "https://shop.example",
  app: "https://app.example",
  downloads: { android: "https://dl.example/a.apk", windows: "https://dl.example/w.exe", linux: "https://dl.example/l.AppImage", page: "https://dl.example" },
};
const samples = SAMPLES as unknown as Record<string, { toName: string; payload: Payload }>;
const input = (kind: string, extra: Partial<RenderInput> = {}): RenderInput => ({
  kind,
  identity: DB.find((d) => d.kind === kind)?.identity ?? "business",
  payload: samples[kind].payload,
  toName: samples[kind].toName,
  links: LINKS,
  ...extra,
});

Deno.test("the registry in the database and the templates agree", () => {
  assert(DB.length >= MIN_KINDS, `read ${DB.length} kinds from the migration`);
  assertEquals([...COMMON_SQL], [...COMMON_VARIABLES]);
  assertEquals(DB.map((d) => d.kind).sort(), Object.keys(TEMPLATES).sort());
  assertEquals(Object.keys(samples).sort(), Object.keys(TEMPLATES).sort());
});

Deno.test("each template fills exactly the variables the database lists", () => {
  DB.forEach(({ kind, vars }) => {
    const t = TEMPLATES[kind];
    // The template's own variables, from a context built like renderEmail's.
    const own = Object.keys(t.vars?.({
      kind, p: samples[kind].payload, doc: (samples[kind].payload.doc ?? null) as Doc | null,
      brand: { identity: "business", name: "X", accent: accentFor(null), contacts: [] },
      businessName: "X", platformName: "Denso POS", recipient: { name: "A", first: "A" }, links: LINKS,
    }) ?? {});
    assertEquals(own.sort(), [...vars].sort(), kind);
  });
});

Deno.test("every kind renders HTML and plain text with nothing left unfilled", () => {
  Object.keys(TEMPLATES).forEach((kind) => {
    const e = renderEmail(input(kind));
    assert(e.subject.length > MIN_SUBJECT, kind);
    [e.subject, e.html, e.text, e.preheader].forEach((part) => assert(!part.includes("{{") && !part.includes("}}"), `${kind}: ${part.slice(0, SHOWN)}`));
    assertStringIncludes(e.html, "<!DOCTYPE html>");
    assertStringIncludes(e.html, 'name="viewport"');
    assertStringIncludes(e.html, "max-width:600px");
    assert(e.text.length > MIN_TEXT, kind);
    assert(!e.text.includes("<"), `${kind} text part has markup`);
  });
});

Deno.test("platform emails carry the platform, business emails the business", () => {
  const code = renderEmail(input("password_changed", { platform: { name: "Denso POS" } }));
  assertEquals(code.fromName, "Denso POS");
  assert(!code.html.includes("Powered by"));
  // The DS logo from the web app, unless the platform set its own; never on a business email.
  assertStringIncludes(code.html, 'src="https://app.example/email-logo.png"');
  const own = renderEmail(input("password_changed", { platform: { name: "Denso POS", logoUrl: "https://cdn.example/l.png" } }));
  assertStringIncludes(own.html, 'src="https://cdn.example/l.png"');
  const receipt = renderEmail(input("sale_receipt", { platform: { name: "Denso POS" } }));
  assertEquals(receipt.fromName, "Example Dairy");
  assertStringIncludes(receipt.html, "Powered by Denso POS");
  assertStringIncludes(receipt.html, "#0f766e");
  // Shown on every business email, whatever the plan (owner's rule, 2026-12-03).
  const noBadge = renderEmail(input("sale_receipt", { shop: { ...samples.sale_receipt.payload.shop, poweredBy: false } }));
  assertStringIncludes(noBadge.html, "Powered by Denso POS");
  // A business can't restyle a security email: its colour is never used there.
  const role = renderEmail(input("role_changed"));
  assert(!role.html.includes("#0f766e"));
});

Deno.test("a part-paid sale is never shown as paid", () => {
  const e = renderEmail(input("sale_receipt"));
  assertStringIncludes(e.html, "Part paid");
  assertStringIncludes(e.text, "Still owed");
  assertStringIncludes(e.text, "KSh 725.00");
  assert(!e.text.includes("(Paid)"));
});

Deno.test("names, items and staff notes are escaped", () => {
  const p = structuredClone(samples.quote_sent.payload);
  p.message = "<script>alert(1)</script>";
  p.doc!.lines = [{ name: "Milk <b>fresh</b>", quantity: 1, unitPrice: 1, total: 1 }];
  const e = renderEmail(input("quote_sent", { payload: p, toName: "<img src=x>" }));
  assert(!e.html.includes("<script>"));
  assert(!e.html.includes("<b>fresh"));
  assert(!e.html.includes("<img src=x>"));
});

Deno.test("{{first_name}} prefers the recipient's own first name over splitting the full name", () => {
  const subject = "Hi {{first_name}}";
  const split = renderEmail(input("quote_sent", { toName: "Mary Ann Otieno", override: { subject } }));
  assertEquals(split.subject, "Hi Mary");
  const own = renderEmail(input("quote_sent", { toName: "Mary Ann Otieno", payload: { ...samples.quote_sent.payload, to_first_name: "Mary Ann" }, override: { subject } }));
  assertEquals(own.subject, "Hi Mary Ann");
});

Deno.test("edited text is used, and an unknown or empty variable stops the email", () => {
  const e = renderEmail(input("quote_sent", { override: { subject: "Quote {{document_number}} for {{first_name}}" } }));
  assertEquals(e.subject, "Quote Q-0007 for Mary");
  assertThrows(() => renderEmail(input("quote_sent", { override: { subject: "Hi {{nope}}" } })), TemplateError, "Unknown variable");
  assertThrows(() => renderEmail(input("quote_sent", { override: { intro: "Call {{business_phone}}" }, shop: { name: "No Phone" } })), TemplateError, "no value");
  assertThrows(() => renderEmail(input("quote_sent", { override: { subject: "Hi {{first_name" } })), TemplateError);
});

Deno.test("invitations show the code, what joining means and three app downloads", () => {
  const e = renderEmail(input("invitation"));
  assertStringIncludes(e.html, "K7PQ-4MZX");
  assertStringIncludes(e.text, "Android");
  ["https://dl.example/a.apk", "https://dl.example/w.exe", "https://dl.example/l.AppImage"].forEach((u) => assertStringIncludes(e.html, u));
  assertStringIncludes(e.html, "https://app.example/?invite=K7PQ4MZX");
  assertStringIncludes(e.text, "Mary Wanjiru");
});

Deno.test("adverts carry the unsubscribe link; order emails don't", () => {
  const ad = renderEmail(input("promotion", { links: { ...LINKS, unsubscribe: "https://u.example/x" } }));
  assertStringIncludes(ad.html, "https://u.example/x");
  assertStringIncludes(ad.text, "Unsubscribe: https://u.example/x");
  assert(!renderEmail(input("order_completed")).html.includes("Unsubscribe"));
});

Deno.test("a business colour too light for text is darkened until it reads", () => {
  const a = accentFor("#fde68a");
  assert(contrast(a.text, "#ffffff") >= AA_TEXT, a.text);
  assertEquals(accentFor("url(x)").fill, "#F59E0B");
});

Deno.test("document PDFs are made from the payload, named by the document number", () => {
  ["sale_receipt", "quote_sent", "sales_invoice_sent", "customer_statement", "purchase_order", "subscription_payment_received", "credit_note_sent"].forEach((kind) => {
    const p = samples[kind].payload;
    const bytes = documentPdf(p.doc as Doc, p.shop ?? { name: "Denso POS" }, kind.startsWith("subscription") ? "platform" : "business");
    assertEquals(new TextDecoder().decode(bytes.slice(0, PDF_MAGIC_LENGTH)), "%PDF-", kind);
    assert(bytes.length > MIN_PDF_BYTES, kind);
  });
  assertEquals(documentFilename({ type: "x", title: "Invoice", number: "INV/21 A" } as Doc), "INV-21-A.pdf");
  const many = structuredClone(samples.sales_invoice_sent.payload.doc) as Doc;
  many.lines = Array.from({ length: LONG_DOC_LINES }, (_, i) => ({ name: `Line ${i}`, quantity: 1, unitPrice: LINE_PRICE, total: LINE_PRICE }));
  assert(documentPdf(many, { name: "Shop" }).length > MIN_LONG_PDF_BYTES, "a long document runs over pages");
  assertThrows(() => documentPdf({ type: "x", title: "", number: "" } as Doc, {}));
});

Deno.test("receipts for plans and add-ons carry the platform's logo; a shop's documents don't", () => {
  const { doc } = samples.subscription_payment_received.payload;
  const images = (b: Uint8Array) => new TextDecoder("latin1").decode(b).includes("/Subtype /Image");
  assert(images(documentPdf(doc as Doc, { name: "Denso POS" }, "platform")), "platform receipt has the logo");
  assert(!images(documentPdf(doc as Doc, { name: "Shop" }, "business")), "shop document has none of ours");
});

Deno.test("an inbox reply reads like an email: staff's words, the quoted message, no heading", () => {
  const out = renderEmail(input("inbox_reply", {
    payload: { ...samples.inbox_reply.payload, body: "Hi <Mary>\n\nIt left at 3pm." },
  }));
  assertEquals(out.subject, "Re: Where is my order?");
  assert(!out.html.includes("<h1"), "no heading");
  assertStringIncludes(out.html, "Hi &lt;Mary&gt;");
  assertStringIncludes(out.html, "I ordered this morning");
  assertStringIncludes(out.text, "Mary Wanjiru");
  assert(!out.text.startsWith("\n"), "the text part starts with the sender");
});

Deno.test("replies to business emails come back to the business's mailbox", async () => {
  const { inboxReplyAddress, inboxMailboxFor, INBOX_MAILBOXES } = await import("../../functions/shared/mailer.ts");
  assertEquals(inboxReplyAddress("sales_invoice_sent", "in.example", "3fa9c0d1e2", "business"), "billing+3fa9c0d1e2@in.example");
  assertEquals(inboxReplyAddress("low_stock_digest", "in.example", "3fa9c0d1e2", "business"), "support+3fa9c0d1e2@in.example");
  assertEquals(inboxReplyAddress("order_placed", undefined, "3fa9c0d1e2", "business"), undefined);
  assertEquals(inboxReplyAddress("order_placed", "in.example", undefined, "business"), undefined);
  assertEquals(inboxReplyAddress("password_reset", "in.example", undefined, "platform"), "accounts@in.example");
  assertEquals(inboxMailboxFor("welcome", "business"), "welcome");
  // The same mailboxes as the database (email_mailboxes).
  // One row: matches " ('business', 'support', ..." in the INSERT.
  // https://regex101.com/?regex=%5E%20%5C(%27(business%7Cplatform)%27%2C%20%27(%5Ba-z%5D%2B)%27&flags=gm&testString=%20(%27business%27%2C%20%27support%27%2C
  const rows = [...sql.matchAll(/^ \('(business|platform)', '([a-z]+)', '[A-Z]/gm)];
  for (const scope of ["business", "platform"] as const) {
    assertEquals(rows.filter((r) => r[1] === scope).map((r) => r[2]), [...INBOX_MAILBOXES[scope]]);
  }
});

// ── Emails written in Compose (20261231046) ─────────────────────────────────────────────────
const VALUES = { first_name: "Mary", last_name: "Wanjiru", full_name: "Mary Wanjiru" };
const BLOCKS: Payload["blocks"] = [
  { t: "heading", text: "Meeting on Friday" },
  { t: "text", text: "Dear {{full_name}},\n\nPlease be **on time**." },
  { t: "image", url: "https://cdn.example/a.png", alt: "The new shop" },
  { t: "button", label: "Open the app, {{first_name}}", url: "https://app.example/x" },
  { t: "notice", text: "Bring your badge." },
];
const COMPOSED = ["staff_message", "platform_owner_message"];
const composed = (kind: string, blocks: Payload["blocks"], subject = "Hi {{first_name}}", values: Record<string, string> = VALUES) =>
  renderEmail(input(kind, { payload: { broadcastSubject: subject, blocks, values }, toName: "Mary Wanjiru" }));

Deno.test("a composed email shows every block in HTML and plain text, with each person's values", () => {
  COMPOSED.forEach((kind) => {
    const e = composed(kind, BLOCKS);
    assertEquals(e.subject, "Hi Mary", kind);
    ["Meeting on Friday", "Dear Mary Wanjiru,", ">on time</strong>", 'src="https://cdn.example/a.png"', 'alt="The new shop"',
      'href="https://app.example/x"', "Open the app, Mary", "Bring your badge."].forEach((x) => assertStringIncludes(e.html, x, kind));
    ["Meeting on Friday", "Dear Mary Wanjiru,", "Please be on time.", "Open the app, Mary: https://app.example/x", "Bring your badge."]
      .forEach((x) => assertStringIncludes(e.text, x, kind));
  });
});

Deno.test("a composed email escapes what was typed and what the values hold", () => {
  const e = composed("staff_message", [{ t: "text", text: "<script>alert(1)</script> {{first_name}}" }], "Hi", { ...VALUES, first_name: "<b>M</b>" });
  assertStringIncludes(e.html, "&lt;script&gt;");
  assertStringIncludes(e.html, "&lt;b&gt;M&lt;/b&gt;");
  assert(!e.html.includes("<script>"));
});

Deno.test("a composed email with a wrong, unfinished or empty value is stopped", () => {
  const text = (t: string) => [{ t: "text" as const, text: t }];
  assertThrows(() => composed("staff_message", text("Hi {{first_nmae}}")), TemplateError, "Unknown variable {{first_nmae}}.");
  assertThrows(() => composed("staff_message", text("Hi"), "Hi {{first_nmae}}"), TemplateError, "Unknown variable {{first_nmae}}.");
  assertThrows(() => composed("staff_message", text("Hi {{")), TemplateError, "unfinished");
  assertThrows(() => composed("staff_message", text("Hi {{last_name}}"), "Hi", { ...VALUES, last_name: "" }), TemplateError, "{{last_name}} has no value for this email.");
  // Each side knows only its own values.
  assertThrows(() => composed("staff_message", text("{{amount_due}}")), TemplateError, "Unknown variable");
  assertThrows(() => composed("platform_owner_message", text("{{branch}}")), TemplateError, "Unknown variable");
});

Deno.test("a composed email only links to and shows https addresses", () => {
  const why = "Links must start with https://.";
  assertThrows(() => composed("staff_message", [{ t: "button", label: "Go", url: "javascript:alert(1)" }]), TemplateError, why);
  assertThrows(() => composed("staff_message", [{ t: "image", url: "http://cdn.example/a.png", alt: "" }]), TemplateError, why);
});

Deno.test("composed emails leave from team@ and support@", async () => {
  const { MAILBOX_FOR_KIND } = await import("../../functions/shared/mailer.ts");
  assertEquals(COMPOSED.map((k) => MAILBOX_FOR_KIND[k]), ["team", "support"]);
});

Deno.test("the preview builds the same email the sender does, and leaves unfinished pieces out", async () => {
  const { composedPayload } = await import("../../functions/shared/email/templates/broadcast.ts");
  COMPOSED.forEach((kind) => {
    const preview = composedPayload({ subject: "Hi {{first_name}}", blocks: BLOCKS, values: { ...VALUES, junk: 3 } });
    assertEquals(renderEmail(input(kind, { payload: preview, toName: "Mary Wanjiru" })).html, composed(kind, BLOCKS).html);
  });
  const unfinished = composedPayload({ subject: " ", blocks: [{ t: "image", url: "", alt: "" }, { t: "button", label: "", url: "https://x.test" }, { t: "text", text: "Hello" }, "x", null], values: null });
  assertEquals(unfinished, { broadcastSubject: "(No subject)", blocks: [{ t: "text", text: "Hello" }], values: {} });
  assertEquals(composedPayload({}), { broadcastSubject: "(No subject)", blocks: [], values: {} });
});

const ORDER_EMAILS = ["order_placed", "payment_received", "payment_failed", "order_preparing", "out_for_delivery", "ready_for_pickup", "order_completed", "order_cancelled"];

Deno.test("every order and delivery email carries the order's status link", () => {
  for (const kind of ORDER_EMAILS) {
    const e = renderEmail(input(kind, { payload: { ...samples[kind].payload, trackingPath: "/track/abc123" } }));
    assertStringIncludes(e.html, "https://shop.example/track/abc123", kind);
    assertStringIncludes(e.text, "https://shop.example/track/abc123", kind);
    assert(!e.text.includes("ordered as a guest"), `${kind}: an account holder is not warned`);
  }
});

Deno.test("a guest's order emails say they have no account and how to follow the order", () => {
  for (const kind of ORDER_EMAILS) {
    const e = renderEmail(input(kind, { payload: { ...samples[kind].payload, trackingPath: "/track/abc123", guest: true } }));
    assertStringIncludes(e.text, "You ordered as a guest, so you have no account.", kind);
  }
});
