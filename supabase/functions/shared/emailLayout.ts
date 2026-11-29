// The one email look every message uses (sign-in codes, invitations, order emails, adverts).
// Table-based with inline styles: what mail apps render reliably. The logo is drawn with HTML
// (a coloured square and a letter), so it shows even with images turned off.

/** Every value put into an email is escaped, so names can't inject HTML. */
export function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export interface LayoutParts {
  appName: string;
  color: string;
  /** Hidden preview text shown next to the subject in the inbox */
  preheader: string;
  heading: string;
  /** Trusted HTML built by the templates below (values already escaped) */
  body: string;
  /** Trusted HTML for the small print (shop contacts, unsubscribe). Default: the generic line. */
  footer?: string;
}

/** One table-based layout with inline styles: what mail apps render reliably. */
/** The app mark: the brand colour with the name's first letter, like the app icon. */
export function logoMark(appName: string, color: string): string {
  const letter = esc((appName.trim()[0] || "D").toUpperCase());
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
  <tr><td width="56" height="56" align="center" valign="middle" bgcolor="${color}" style="width:56px;height:56px;background:${color};border-radius:12px;font:800 30px/56px -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1c1917;text-align:center;">${letter}</td></tr>
</table>`;
}

export function layout({ appName, color, preheader, heading, body, footer }: LayoutParts): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(heading)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f5f7;">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border-radius:12px;">
      <tr><td align="center" style="padding:28px 24px 8px;">
        ${logoMark(appName, color)}
        <div style="margin-top:10px;font:600 15px/1.3 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">${esc(appName)}</div>
      </td></tr>
      <tr><td style="padding:12px 28px 28px;font:15px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#334155;">
        <h1 style="margin:0 0 12px;font:700 20px/1.3 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">${esc(heading)}</h1>
        ${body}
      </td></tr>
      <tr><td style="padding:0 28px;"><div style="height:1px;background:#e2e8f0;"></div></td></tr>
      <tr><td style="padding:16px 28px 24px;font:12px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#94a3b8;">
        ${footer ?? `Sent by ${esc(appName)}. If this wasn't meant for you, you can ignore it.`}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

/** A code in large, easy-to-copy type. */
export function codeBox(code: string, color: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;">
  <tr><td style="padding:14px 22px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font:700 28px/1 'SFMono-Regular',Menlo,Consolas,monospace;letter-spacing:6px;color:${color};">${esc(code)}</td></tr>
</table>`;
}

export function button(href: string, label: string, color: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px;">
  <tr><td style="border-radius:8px;background:${color};">
    <a href="${esc(href)}" style="display:inline-block;padding:12px 20px;font:600 14px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;text-decoration:none;border-radius:8px;">${esc(label)}</a>
  </td></tr>
</table>`;
}

export const p = (html: string) => `<p style="margin:0 0 12px;">${html}</p>`;
