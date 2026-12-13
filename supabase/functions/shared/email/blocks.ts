// The pieces every email is built from. Each block renders twice: as table-based HTML with inline
// styles (what Gmail, Outlook and Apple Mail render reliably) and as plain text for the text part.
// Templates return blocks, never HTML, so every value passes through esc().
import { esc } from "./format.ts";
import { type Accent, FONT, PALETTE } from "./theme.ts";

export interface Line {
  name: string;
  /** "3 L x KSh 100.00" or a date. */
  detail?: string;
  amount: string;
}

export interface Total {
  label: string;
  amount: string;
  strong?: boolean;
}

export interface LinkItem {
  label: string;
  href: string;
  meta?: string;
}

export type Block =
  | { t: "p"; text: string }
  | { t: "small"; text: string }
  /** A heading inside the email (the email's own heading is the page's). */
  | { t: "heading"; text: string }
  /** The one large figure: an amount or count, with an optional status word. */
  | { t: "figure"; label: string; value: string; status?: string; tone?: "good" | "warn" | "plain" }
  | { t: "code"; code: string; caption: string }
  | { t: "facts"; rows: ReadonlyArray<readonly [string, string]> }
  | { t: "items"; lines: ReadonlyArray<Line>; totals: ReadonlyArray<Total> }
  | { t: "list"; items: ReadonlyArray<{ title: string; meta?: string }> }
  | { t: "notice"; text: string; tone: "info" | "warn" }
  | { t: "quote"; text: string; by?: string }
  | { t: "button"; label: string; href: string }
  | { t: "links"; title: string; links: ReadonlyArray<LinkItem> }
  | { t: "image"; src: string; alt: string; href?: string };

const TEXT = `font-family:${FONT};`;

/** Plain text with **bold** markers to HTML (escaped first). */
export function inline(text: string): string {
  // Text between double asterisks: matches "**KSh 100**" in "Paid **KSh 100**", nothing in "2*3".
  // https://regex101.com/?regex=%5C*%5C*(.%2B%3F)%5C*%5C*&testString=Paid%20**KSh%20100**
  const bold = esc(text).replace(/\*\*(.+?)\*\*/g, `<strong style="color:${PALETTE.ink};font-weight:600;">$1</strong>`);
  // Line breaks: matches the break in "Line one\nLine two", nothing in "One line".
  // https://regex101.com/?regex=%5Cn&testString=Line%20one%0ALine%20two
  return bold.replace(/\n/g, "<br>");
}

/** The same text without the bold markers, for the plain-text part. */
export function plain(text: string): string {
  // The markers themselves: matches both "**" in "**KSh 100**".
  // https://regex101.com/?regex=%5C*%5C*&testString=**KSh%20100**
  return text.replace(/\*\*/g, "");
}

const TONE: Readonly<Record<string, string>> = { good: PALETTE.good, warn: PALETTE.warn, plain: PALETTE.muted };

type HtmlRenderer = (b: Block, accent: Accent) => string;

const HTML: Readonly<Record<Block["t"], HtmlRenderer>> = {
  p: (b) => `<p style="margin:0 0 16px;${TEXT}font-size:15px;line-height:1.6;color:${PALETTE.body};">${inline((b as { text: string }).text)}</p>`,
  heading: (b) => `<h2 style="margin:8px 0 12px;${TEXT}font-size:19px;line-height:1.35;font-weight:700;color:${PALETTE.ink};">${inline((b as { text: string }).text)}</h2>`,
  small: (b) => `<p style="margin:0 0 12px;${TEXT}font-size:13px;line-height:1.5;color:${PALETTE.muted};">${inline((b as { text: string }).text)}</p>`,
  figure: (b) => {
    const f = b as Extract<Block, { t: "figure" }>;
    const status = f.status
      ? `<td align="right" valign="bottom" style="${TEXT}font-size:13px;font-weight:600;color:${TONE[f.tone ?? "plain"]};white-space:nowrap;padding-bottom:6px;">${esc(f.status)}</td>`
      : "";
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;border-top:1px solid ${PALETTE.rule};border-bottom:1px solid ${PALETTE.rule};">
<tr><td style="padding:14px 0;">
<div style="${TEXT}font-size:13px;color:${PALETTE.muted};">${esc(f.label)}</div>
<div style="${TEXT}font-size:30px;line-height:1.2;font-weight:700;color:${PALETTE.ink};font-variant-numeric:tabular-nums;letter-spacing:-0.5px;">${esc(f.value)}</div>
</td>${status}</tr></table>`;
  },
  code: (b, accent) => {
    const c = b as Extract<Block, { t: "code" }>;
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;">
<tr><td style="padding:14px 20px;background:${PALETTE.wash};border-left:3px solid ${accent.fill};${TEXT}font-size:28px;line-height:1;font-weight:700;letter-spacing:5px;color:${PALETTE.ink};font-family:'SFMono-Regular',Menlo,Consolas,monospace;">${esc(c.code)}</td></tr>
<tr><td style="padding-top:8px;${TEXT}font-size:13px;color:${PALETTE.muted};">${esc(c.caption)}</td></tr></table>`;
  },
  facts: (b) => {
    const rows = (b as Extract<Block, { t: "facts" }>).rows.filter(([, v]) => v)
      .map(([k, v]) => `<tr><td valign="top" width="1%" style="width:1%;padding:6px 28px 6px 0;${TEXT}font-size:14px;color:${PALETTE.muted};white-space:nowrap;border-bottom:1px solid ${PALETTE.rule};">${esc(k)}</td>
<td valign="top" style="padding:6px 0;${TEXT}font-size:14px;color:${PALETTE.ink};border-bottom:1px solid ${PALETTE.rule};">${esc(v)}</td></tr>`).join("");
    return rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">${rows}</table>` : "";
  },
  items: (b) => {
    const it = b as Extract<Block, { t: "items" }>;
    const lines = it.lines.map((l) => `<tr><td valign="top" style="padding:9px 12px 9px 0;border-bottom:1px solid ${PALETTE.rule};${TEXT}font-size:14px;color:${PALETTE.ink};">${esc(l.name)}${l.detail ? `<div style="font-size:13px;color:${PALETTE.muted};padding-top:2px;">${esc(l.detail)}</div>` : ""}</td>
<td valign="top" align="right" style="padding:9px 0;border-bottom:1px solid ${PALETTE.rule};${TEXT}font-size:14px;color:${PALETTE.ink};white-space:nowrap;font-variant-numeric:tabular-nums;">${esc(l.amount)}</td></tr>`).join("");
    const totals = it.totals.map((t) => {
      const style = t.strong ? `font-weight:700;color:${PALETTE.ink};font-size:15px;` : `color:${PALETTE.muted};font-size:14px;`;
      return `<tr><td style="padding:5px 12px 0 0;${TEXT}${style}">${esc(t.label)}</td><td align="right" style="padding:5px 0 0;${TEXT}${style}white-space:nowrap;font-variant-numeric:tabular-nums;">${esc(t.amount)}</td></tr>`;
    }).join("");
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">${lines}${totals}</table>`;
  },
  list: (b) => {
    const rows = (b as Extract<Block, { t: "list" }>).items.map((i) => `<tr><td style="padding:8px 0;border-bottom:1px solid ${PALETTE.rule};${TEXT}font-size:14px;color:${PALETTE.ink};">${esc(i.title)}</td>
<td align="right" style="padding:8px 0;border-bottom:1px solid ${PALETTE.rule};${TEXT}font-size:13px;color:${PALETTE.muted};white-space:nowrap;">${esc(i.meta ?? "")}</td></tr>`).join("");
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">${rows}</table>`;
  },
  notice: (b) => {
    const n = b as Extract<Block, { t: "notice" }>;
    const edge = n.tone === "warn" ? PALETTE.warn : PALETTE.muted;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
<tr><td style="padding:12px 16px;background:${PALETTE.wash};border-left:3px solid ${edge};${TEXT}font-size:14px;line-height:1.55;color:${PALETTE.body};">${inline(n.text)}</td></tr></table>`;
  },
  quote: (b) => {
    const q = b as Extract<Block, { t: "quote" }>;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
<tr><td style="padding:2px 0 2px 16px;border-left:3px solid ${PALETTE.rule};${TEXT}font-size:15px;line-height:1.6;color:${PALETTE.body};font-style:italic;">${inline(q.text)}${q.by ? `<div style="font-style:normal;font-size:13px;color:${PALETTE.muted};padding-top:4px;">${esc(q.by)}</div>` : ""}</td></tr></table>`;
  },
  button: (b, accent) => {
    const btn = b as Extract<Block, { t: "button" }>;
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px;">
<tr><td bgcolor="${accent.fill}" style="border-radius:6px;background:${accent.fill};">
<a href="${esc(btn.href)}" style="display:inline-block;padding:12px 22px;${TEXT}font-size:15px;font-weight:600;line-height:1;color:${accent.onFill};text-decoration:none;border-radius:6px;">${esc(btn.label)}</a>
</td></tr></table>`;
  },
  links: (b, accent) => {
    const l = b as Extract<Block, { t: "links" }>;
    const rows = l.links.map((x) => `<tr><td style="padding:8px 0;border-bottom:1px solid ${PALETTE.rule};${TEXT}font-size:14px;"><a href="${esc(x.href)}" style="color:${accent.text};font-weight:600;text-decoration:none;">${esc(x.label)}</a></td>
<td align="right" style="padding:8px 0;border-bottom:1px solid ${PALETTE.rule};${TEXT}font-size:13px;color:${PALETTE.muted};">${esc(x.meta ?? "")}</td></tr>`).join("");
    return `<div style="${TEXT}font-size:14px;font-weight:600;color:${PALETTE.ink};margin:0 0 4px;">${esc(l.title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">${rows}</table>`;
  },
  image: (b) => {
    const i = b as Extract<Block, { t: "image" }>;
    const img = `<img src="${esc(i.src)}" alt="${esc(i.alt)}" width="528" style="display:block;width:100%;max-width:528px;height:auto;border:0;border-radius:6px;margin:0 0 20px;">`;
    return i.href ? `<a href="${esc(i.href)}">${img}</a>` : img;
  },
};

type TextRenderer = (b: Block) => string;

const RULE_WIDTH = 40;
const MIN_GAP = 2;
const pad = (left: string, right: string): string => `${left}${" ".repeat(Math.max(MIN_GAP, RULE_WIDTH - left.length - right.length))}${right}`;

const TEXT_PART: Readonly<Record<Block["t"], TextRenderer>> = {
  p: (b) => plain((b as { text: string }).text),
  heading: (b) => plain((b as { text: string }).text),
  small: (b) => plain((b as { text: string }).text),
  figure: (b) => {
    const f = b as Extract<Block, { t: "figure" }>;
    return `${f.label}: ${f.value}${f.status ? ` (${f.status})` : ""}`;
  },
  code: (b) => {
    const c = b as Extract<Block, { t: "code" }>;
    return `    ${c.code}\n${c.caption}`;
  },
  facts: (b) => (b as Extract<Block, { t: "facts" }>).rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n"),
  items: (b) => {
    const it = b as Extract<Block, { t: "items" }>;
    return [
      ...it.lines.map((l) => pad(l.name, l.amount) + (l.detail ? `\n  ${l.detail}` : "")),
      "-".repeat(RULE_WIDTH),
      ...it.totals.map((t) => pad(t.label, t.amount)),
    ].join("\n");
  },
  list: (b) => (b as Extract<Block, { t: "list" }>).items.map((i) => `- ${i.title}${i.meta ? ` (${i.meta})` : ""}`).join("\n"),
  notice: (b) => plain((b as { text: string }).text),
  quote: (b) => {
    const q = b as Extract<Block, { t: "quote" }>;
    return `"${plain(q.text)}"${q.by ? `\n  ${q.by}` : ""}`;
  },
  button: (b) => {
    const btn = b as Extract<Block, { t: "button" }>;
    return `${btn.label}: ${btn.href}`;
  },
  links: (b) => {
    const l = b as Extract<Block, { t: "links" }>;
    return [l.title, ...l.links.map((x) => `- ${x.label}${x.meta ? ` (${x.meta})` : ""}: ${x.href}`)].join("\n");
  },
  image: () => "",
};

export const blockHtml = (b: Block, accent: Accent): string => HTML[b.t](b, accent);
export const blockText = (b: Block): string => TEXT_PART[b.t](b);
