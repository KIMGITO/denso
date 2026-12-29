// The frame around every email: a thin accent rule, the sender's logo and name on the left, the
// content, then the small print outside the card. Platform emails (account, security, invitations,
// subscription) carry the platform's name and amber; business emails carry the business's logo,
// name and colour, with "Powered by <platform>" always.
import { type Block, blockHtml, blockText, inline, plain } from "./blocks.ts";
import { esc } from "./format.ts";
import { type Accent, FONT, PALETTE } from "./theme.ts";

export interface Brand {
  identity: "platform" | "business";
  name: string;
  accent: Accent;
  /** https logo, shown at 36px high; otherwise a lettered tile. */
  logo?: string;
  contacts: ReadonlyArray<string>;
  footerNote?: string;
  /** "Powered by Denso POS" under every business email. */
  poweredBy?: string;
  supportEmail?: string;
  termsUrl?: string;
}

export interface Page {
  brand: Brand;
  preheader: string;
  heading: string;
  blocks: ReadonlyArray<Block>;
  /** Why they got it, in one sentence. */
  why: string;
  unsubscribe?: string;
}

const TEXT = `font-family:${FONT};`;
const PREHEADER_MAX = 140;
const UNDERLINE_MAX = 60;

function mark(brand: Brand): string {
  if (brand.logo && brand.identity === "platform") {
    // The platform logo is the square icon, so the name goes beside it.
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="32" height="32" valign="middle"><img src="${esc(brand.logo)}" alt="" width="32" height="32" style="display:block;width:32px;height:32px;border:0;border-radius:7px;"></td>
<td style="padding-left:10px;${TEXT}font-size:15px;font-weight:600;color:${PALETTE.ink};">${esc(brand.name)}</td></tr></table>`;
  }
  if (brand.logo) {
    return `<img src="${esc(brand.logo)}" alt="${esc(brand.name)}" height="36" style="display:block;height:36px;width:auto;max-width:180px;border:0;">`;
  }
  const letter = esc((brand.name.trim()[0] || "D").toUpperCase());
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="32" height="32" align="center" valign="middle" bgcolor="${brand.accent.fill}" style="width:32px;height:32px;border-radius:6px;background:${brand.accent.fill};${TEXT}font-size:17px;font-weight:700;line-height:32px;color:${brand.accent.onFill};">${letter}</td>
<td style="padding-left:10px;${TEXT}font-size:15px;font-weight:600;color:${PALETTE.ink};">${esc(brand.name)}</td></tr></table>`;
}

function footer(page: Page): string {
  const b = page.brand;
  const lines = [
    `<strong style="color:${PALETTE.body};font-weight:600;">${esc(b.name)}</strong>${b.contacts.length ? `<br>${b.contacts.map(esc).join(" &nbsp;|&nbsp; ")}` : ""}`,
    b.footerNote ? inline(b.footerNote) : "",
    esc(page.why),
    page.unsubscribe ? `<a href="${esc(page.unsubscribe)}" style="color:${PALETTE.muted};text-decoration:underline;">Unsubscribe from these emails</a>` : "",
    b.identity === "platform" && b.supportEmail ? `Questions? Write to ${esc(b.supportEmail)}.` : "",
    b.identity === "platform" && b.termsUrl ? `<a href="${esc(b.termsUrl)}" style="color:${PALETTE.muted};">Terms and privacy</a>` : "",
    b.poweredBy ? esc(b.poweredBy) : "",
  ].filter(Boolean);
  return lines.map((l) => `<p style="margin:0 0 8px;">${l}</p>`).join("");
}

export function renderHtml(page: Page): string {
  const accent = page.brand.accent;
  const body = page.blocks.map((b) => blockHtml(b, accent)).join("\n");
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(page.heading || page.brand.name)}</title>
<style>
  @media (max-width: 620px) {
    .card-pad { padding-left: 20px !important; padding-right: 20px !important; }
    .outer-pad { padding: 12px 8px !important; }
    h1 { font-size: 20px !important; }
  }
  a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; }
</style>
</head>
<body style="margin:0;padding:0;background:${PALETTE.page};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(page.preheader.slice(0, PREHEADER_MAX))}&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PALETTE.page}" style="background:${PALETTE.page};">
<tr><td align="center" class="outer-pad" style="padding:28px 12px;">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
<tr><td bgcolor="${PALETTE.card}" style="background:${PALETTE.card};border:1px solid ${PALETTE.rule};border-top:3px solid ${accent.fill};border-radius:8px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="card-pad" style="padding:24px 36px 4px;">${mark(page.brand)}</td></tr>
<tr><td class="card-pad" style="padding:20px 36px 12px;">
${page.heading ? `<h1 style="margin:0 0 16px;${TEXT}font-size:22px;line-height:1.3;font-weight:700;color:${PALETTE.ink};">${esc(page.heading)}</h1>` : ""}
${body}
</td></tr>
</table>
</td></tr>
<tr><td class="card-pad" style="padding:20px 36px 8px;${TEXT}font-size:12px;line-height:1.55;color:${PALETTE.muted};">${footer(page)}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}

/** The plain-text part: the same content, in reading order. */
export function renderText(page: Page): string {
  const b = page.brand;
  return [
    b.name,
    "",
    // A reply has no heading: the text starts with what staff wrote.
    ...(page.heading ? [page.heading, "=".repeat(Math.min(page.heading.length, UNDERLINE_MAX)), ""] : []),
    ...page.blocks.map(blockText).filter(Boolean).flatMap((t) => [t, ""]),
    "--",
    [b.name, ...b.contacts].join(" | "),
    b.footerNote ? plain(b.footerNote) : "",
    page.why,
    page.unsubscribe ? `Unsubscribe: ${page.unsubscribe}` : "",
    b.identity === "platform" && b.supportEmail ? `Questions? Write to ${b.supportEmail}.` : "",
    b.poweredBy ?? "",
  ].filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n").trim() + "\n";
}
