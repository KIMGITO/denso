// The platform's shop directory, /shops on the platform address (20261226001). Only shops that
// said yes (Website > Search engines) and are open; each links to its own home address, so the
// shops are found from here without depending on it. Built on the server, no scripts.
import { escapeHtml } from '../src/render';
import { platformHead, PlatformSite } from './plansPage';

export interface DirectoryShop {
  name: string;
  url: string;
  industry?: string;
  tagline?: string;
  town?: string;
}

const INDUSTRY: Record<string, string> = {
  food_grocery: 'Food and groceries', restaurant: 'Restaurants', beauty: 'Health and beauty', fashion: 'Fashion',
  electronics: 'Electronics', pharmacy: 'Pharmacies', hardware: 'Hardware', professional_services: 'Services',
  logistics: 'Delivery', general_retail: 'Shops', other: 'Other',
};

export function directoryPageHtml(site: PlatformSite, shops: DirectoryShop[], siteUrl: string): string {
  const title = `Shops on ${site.name}`;
  const description = `${shops.length} shops with their own websites on ${site.name}: order online from each one.`;
  const groups = new Map<string, DirectoryShop[]>();
  for (const shop of shops) {
    const label = INDUSTRY[shop.industry ?? 'other'] ?? 'Other';
    groups.set(label, [...(groups.get(label) ?? []), shop]);
  }
  const sections = Array.from(groups).sort(([a], [b]) => a.localeCompare(b)).map(([label, list]) => `<section><h2>${escapeHtml(label)}</h2><ul>${list
    .map((s) => `<li><a href="${escapeHtml(s.url)}">${escapeHtml(s.name)}</a>${s.town ? ` <span>${escapeHtml(s.town)}</span>` : ''}${s.tagline ? `<p>${escapeHtml(s.tagline)}</p>` : ''}</li>`)
    .join('')}</ul></section>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(siteUrl)}/shops">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${escapeHtml(siteUrl)}/shops">
${platformHead(site, siteUrl, site.name, description)}
<style>
:root{--bg:#fffdf9;--card:#fff;--text:#1f2937;--muted:#6b7280;--line:#e5e7eb;--accent:#b45309;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#0f172a;--card:#111c33;--text:#e5e7eb;--muted:#9ca3af;--line:#233150;--accent:#fbbf24;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.wrap{max-width:60rem;margin:0 auto;padding:32px 16px 48px}h1{margin:0 0 8px}header p{color:var(--muted);margin:0}
section{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 20px;margin-top:16px}
h2{font-size:1.05rem;margin:0 0 8px}ul{list-style:none;padding:0;margin:0;display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}
a{color:var(--accent);font-weight:600}li span{color:var(--muted);font-size:13px}li p{margin:2px 0 0;color:var(--muted);font-size:13px}
footer{margin-top:32px;text-align:center;font-size:13px;color:var(--muted)}footer a{color:inherit;font-weight:400}
</style>
</head>
<body>
<div class="wrap">
<header><h1>${escapeHtml(title)}</h1><p>Each shop has its own website. Listed only when the shop asked to be.</p></header>
<main>${sections || '<section><p>No shops are listed yet.</p></section>'}</main>
<footer><p><a href="/">${escapeHtml(site.name)} plans and prices</a> · <a href="/terms">Terms of Use</a> · <a href="/privacy">Privacy Policy</a></p></footer>
</div>
</body>
</html>`;
}
