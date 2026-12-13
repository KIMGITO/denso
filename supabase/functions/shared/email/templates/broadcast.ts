// Emails people write in Compose (20261231046): an owner or admin to chosen workers, the platform to
// company owners. The payload holds the subject, the pieces and this person's values. A value the
// email uses but this person lacks stops the email, and so does a link that isn't https.
import type { Block } from "../blocks.ts";
import { str } from "../format.ts";
import type { BroadcastBlock, Ctx, Payload, Template } from "../types.ts";
import { fill, TemplateError } from "../variables.ts";

/** What can be put in with {{...}}: fn_email_broadcast_values and src/services/emailBroadcasts.ts list the same. */
export const WORKER_VALUES = ["first_name", "last_name", "full_name", "role", "branch", "company", "phone", "sender_name"] as const;
export const OWNER_VALUES = ["first_name", "last_name", "full_name", "company", "plan", "renewal_date", "amount_due", "days_left"] as const;

/** Blank lines separate paragraphs: matches the gap in "Hi\n\nThanks", not the single break in "Hi\nThanks". */
// https://regex101.com/?regex=%5Cn%5Cs*%5Cn&testString=Hi%0A%0AThanks
const PARAGRAPH_BREAK = /\n\s*\n/;

function secure(url: string): string {
  if (!str(url).startsWith("https://")) throw new TemplateError("Links must start with https://.");
  return url;
}

function toBlocks(b: BroadcastBlock, f: (text: string) => string): Block[] {
  switch (b.t) {
    case "heading": return [{ t: "heading", text: f(b.text) }];
    case "text":
      return f(b.text).split(PARAGRAPH_BREAK).map((p) => p.trim()).filter(Boolean).map((text) => ({ t: "p" as const, text }));
    case "image": return [{ t: "image", src: secure(b.url), alt: f(str(b.alt)) }];
    case "button": return [{ t: "button", label: f(b.label), href: secure(b.url) }];
    case "notice": return [{ t: "notice", text: f(b.text), tone: "info" }];
    default: throw new TemplateError("This email has a piece we don't know.");
  }
}

function composed(known: ReadonlyArray<string>, why: string): Template {
  const filler = (c: Ctx) => (text: string) => fill(str(text), c.p.values ?? {}, known);
  return {
    text: { subject: "{{broadcast_subject}}", preheader: "", heading: "", intro: "" },
    vars: (c) => ({ broadcast_subject: filler(c)(str(c.p.broadcastSubject)) }),
    body: (c) => (c.p.blocks ?? []).flatMap((b) => toBlocks(b, filler(c))),
    why,
  };
}

export const BROADCAST: Readonly<Record<string, Template>> = {
  staff_message: composed(WORKER_VALUES, "You're getting this because you work at {{business_name}}."),
  platform_owner_message: composed(OWNER_VALUES,
    "You're getting this because you own a company on {{platform_name}}. You can turn this news off in Profile, My emails."),
};

/** What the app sends for a preview or a test, made safe to render: pieces still being filled in
 *  (a picture not chosen yet, a button with no words) are left out. */
export function composedPayload(raw: { subject?: unknown; blocks?: unknown; values?: unknown }): Payload {
  const filled = (b: Record<string, unknown>): boolean =>
    b.t === "image" ? !!str(b.url) : b.t === "button" ? !!str(b.url) && !!str(b.label).trim() : true;
  const blocks = (Array.isArray(raw.blocks) ? raw.blocks : [])
    .filter((b): b is Record<string, unknown> => !!b && typeof b === "object").filter(filled) as unknown as BroadcastBlock[];
  const values = Object.fromEntries(Object.entries((raw.values ?? {}) as Record<string, unknown>)
    .filter((e): e is [string, string] => typeof e[1] === "string"));
  return { broadcastSubject: str(raw.subject).trim() || "(No subject)", blocks, values };
}
