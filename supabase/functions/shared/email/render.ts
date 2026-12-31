// Builds one email from its kind, payload and branding: the business's (or platform's) edited
// text over the default, {{variables}} filled from the record, fixed content (figures, lines,
// codes) from the template, then the HTML and plain-text parts.
import type { Block } from "./blocks.ts";
import { type Brand, renderHtml, renderText } from "./layout.ts";
import { str } from "./format.ts";
import { accentFor } from "./theme.ts";
import { COMMON_VARIABLES, fill, TemplateError } from "./variables.ts";
import type { Ctx, Doc, Links, Payload, Platform, Shop, Template, TemplateText } from "./types.ts";
import { ACCOUNT } from "./templates/account.ts";
import { TEAM } from "./templates/team.ts";
import { BILLING } from "./templates/billing.ts";
import { MAINTENANCE } from "./templates/maintenance.ts";
import { EXPORTS } from "./templates/exports.ts";
import { BACKUPS } from "./templates/backups.ts";
import { ORDERS } from "./templates/orders.ts";
import { SALES } from "./templates/sales.ts";
import { BUYING } from "./templates/buying.ts";
import { DIGESTS } from "./templates/digests.ts";
import { MARKETING } from "./templates/marketing.ts";
import { INBOX } from "./templates/inbox.ts";
import { BROADCAST } from "./templates/broadcast.ts";
import { SHOPPING } from "./templates/shopping.ts";

export const TEMPLATES: Readonly<Record<string, Template>> = {
  ...ACCOUNT, ...TEAM, ...BILLING, ...MAINTENANCE, ...EXPORTS, ...BACKUPS, ...ORDERS, ...SALES, ...BUYING, ...DIGESTS, ...MARKETING, ...INBOX, ...BROADCAST, ...SHOPPING,
};

/** A business's or the platform's own words (email_template_overrides). */
export interface Override {
  subject?: string | null;
  preheader?: string | null;
  heading?: string | null;
  intro?: string | null;
  button_label?: string | null;
  note?: string | null;
}

export interface RenderInput {
  kind: string;
  identity: "platform" | "business";
  payload: Payload;
  toName?: string | null;
  /** Fresh branding (fn_email_render_context); falls back to the payload's. */
  shop?: Shop | null;
  platform?: Platform | null;
  override?: Override | null;
  links: Links;
}

export interface Rendered {
  subject: string;
  preheader: string;
  html: string;
  text: string;
  fromName: string;
  replyTo?: string;
}

const DEFAULT_PLATFORM = "Denso POS";
// Whitespace runs: matches the gap in "Mary  Wanjiru" and the line break in "A\nB".
// https://regex101.com/?regex=%5Cs%2B&testString=Mary%20%20Wanjiru
const SPACES = /\s+/;
const SPACES_ALL = /\s+/g;
// A blank line between paragraphs: matches "\n\n" and "\n  \n", not a single "\n".
// https://regex101.com/?regex=%5Cn%5Cs*%5Cn&testString=One%0A%0ATwo
const PARAGRAPH_BREAK = /\n\s*\n/;
const FALLBACK_NAME = "there";

/** The platform's logo: its own https logo if set, else the DS icon the web app serves
 *  (public/email-logo.png, made by scripts/denso-icon/generate.py). None without an https app. */
function platformLogo(platform: Platform, links: Links): string | undefined {
  if (platform.logoUrl?.startsWith("https://")) return platform.logoUrl;
  const app = (links.app || platform.appUrl || Deno.env.get("WEB_APP_URL"))?.replace(/\/+$/, "");
  return app?.startsWith("https://") ? `${app}/email-logo.png` : undefined;
}

function brandFor(input: RenderInput, shop: Shop, platform: Platform): Brand {
  const platformName = str(platform.name) || DEFAULT_PLATFORM;
  if (input.identity === "platform") {
    return {
      identity: "platform",
      name: platformName,
      accent: accentFor(null),
      logo: platformLogo(platform, input.links),
      contacts: [],
      footerNote: platform.footerNote,
      supportEmail: platform.supportEmail,
      termsUrl: platform.termsUrl,
    };
  }
  return {
    identity: "business",
    name: str(shop.name) || "Our shop",
    accent: accentFor(shop.color),
    logo: shop.logo?.startsWith("https://") ? shop.logo : undefined,
    contacts: [shop.phone, shop.email, shop.address].filter((x): x is string => !!x),
    footerNote: shop.footerNote,
    // Always shown, whatever the plan (owner's rule, 2026-12-03).
    poweredBy: `Powered by ${platformName}`,
  };
}

/** Override text wins where it isn't empty. */
function words(def: TemplateText, o: Override | null | undefined): TemplateText {
  const pick = (own: string | null | undefined, base: string | undefined): string | undefined =>
    own && own.trim() ? own : base;
  return {
    subject: pick(o?.subject, def.subject) ?? "",
    preheader: pick(o?.preheader, def.preheader) ?? "",
    heading: pick(o?.heading, def.heading) ?? "",
    intro: pick(o?.intro, def.intro) ?? "",
    button: pick(o?.button_label, def.button),
    note: pick(o?.note, def.note),
  };
}

export interface RenderCtx extends Ctx {
  shop: Shop;
  platform: Platform;
}

function contextFor(input: RenderInput): RenderCtx {
  const shop: Shop = input.shop ?? input.payload.shop ?? {};
  const platform: Platform = input.platform ?? input.payload.platform ?? {};
  const brand = brandFor(input, shop, platform);
  const recipient = str(input.toName).trim();
  const platformName = str(platform.name) || DEFAULT_PLATFORM;
  return {
    kind: input.kind,
    p: input.payload,
    doc: (input.payload.doc ?? null) as Doc | null,
    brand,
    businessName: str(shop.name) || platformName,
    platformName,
    // The recipient's own first name when the sender put it in the payload (to_first_name, from a
    // row's first_name, 20261231018); otherwise the first word of the full name.
    recipient: { name: recipient, first: str(input.payload.to_first_name).trim() || (recipient.split(SPACES)[0] ?? "") },
    links: input.links,
    shop,
    platform,
  };
}

export function renderEmail(input: RenderInput): Rendered {
  const def = TEMPLATES[input.kind];
  if (!def) throw new TemplateError(`No template for "${input.kind}".`);
  const c = contextFor(input);
  const values: Record<string, string> = {
    first_name: c.recipient.first || FALLBACK_NAME,
    recipient_name: c.recipient.name || FALLBACK_NAME,
    business_name: c.businessName,
    business_phone: str(c.shop.phone),
    business_email: str(c.shop.email),
    platform_name: c.platformName,
    ...(def.vars?.(c) ?? {}),
  };
  const known = Object.keys(values);
  const t = words(def.text, input.override);
  const f = (text: string): string => fill(text, values, known);

  const link = def.link?.(c);
  const blocks: Block[] = [
    ...f(t.intro).split(PARAGRAPH_BREAK).map((para) => ({ t: "p" as const, text: para.trim() })).filter((b) => b.text),
    ...(def.body?.(c) ?? []),
    ...(link && t.button ? [{ t: "button" as const, label: f(t.button), href: link }] : []),
    ...(t.note ? [{ t: "small" as const, text: f(t.note) }] : []),
  ];
  const subject = f(t.subject).replace(SPACES_ALL, " ").trim();
  const page = {
    brand: c.brand,
    preheader: f(t.preheader),
    heading: f(t.heading),
    blocks,
    why: f(def.why),
    unsubscribe: input.links.unsubscribe,
  };
  return {
    subject,
    preheader: page.preheader,
    html: renderHtml(page),
    text: renderText(page),
    fromName: input.identity === "platform"
      ? str(c.platform.senderName) || c.platformName
      : str(c.shop.senderName) || c.brand.name,
    replyTo: (input.identity === "platform" ? c.platform.replyTo : c.shop.replyTo) || undefined,
  };
}
