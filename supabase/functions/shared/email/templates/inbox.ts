// Replies written in Email > Inbox (20261223002). They read like a normal email: the words staff
// wrote, then the message they answer, quoted. No heading and no button. The sender, mailbox and
// reply address come from the payload's "inbox" part (email-drain).
import type { Block } from "../blocks.ts";
import { dateTime, str } from "../format.ts";
import type { Ctx, Template } from "../types.ts";

/** Blank lines separate paragraphs: matches the gap in "Hi\n\nThanks", not the single break in "Hi\nThanks". */
// https://regex101.com/?regex=%5Cn%5Cs*%5Cn&testString=Hi%0A%0AThanks
const PARAGRAPH_BREAK = /\n\s*\n/;
/** Quoted text kept in the email; the rest is in the app. */
const QUOTE_MAX = 1500;

function replyBody(c: Ctx): Block[] {
  const paragraphs = str(c.p.body).split(PARAGRAPH_BREAK).map((p) => p.trim()).filter(Boolean)
    .map((text) => ({ t: "p" as const, text }));
  const quoted = str(c.p.quoted).trim();
  if (!quoted) return paragraphs;
  const by = [str(c.p.quotedBy), c.p.quotedAt ? dateTime(c.p.quotedAt) : ""].filter(Boolean).join(", ");
  const text = quoted.length > QUOTE_MAX ? `${quoted.slice(0, QUOTE_MAX)}...` : quoted;
  return [...paragraphs, { t: "quote" as const, text, by: by ? `${by} wrote` : undefined }];
}

const reply = (why: string): Template => ({
  text: { subject: "{{reply_subject}}", preheader: "", heading: "", intro: "" },
  vars: (c) => ({ reply_subject: str(c.p.subject) || `Message from ${c.businessName}` }),
  body: replyBody,
  why,
});

export const INBOX: Readonly<Record<string, Template>> = {
  inbox_reply: reply("You're getting this because you wrote to {{business_name}}."),
  platform_inbox_reply: reply("You're getting this because you wrote to {{platform_name}}."),
};
