// The public legal pages: Terms of Use, Privacy Policy and License Agreement, served on the
// platform address (https://denso.co.ke/terms, /privacy, /license; the test site on its own domain) and at
// /legal/<page> on every other address. Built at website build time (scripts/prerender.ts)
// from TERMS.md, PRIVACY.md and LICENSE at the repository root, so the apps, the installers and
// the web always say the same thing. Plain HTML with its own styles and no scripts.
import { escapeHtml } from './render';
import { platformPage, type PlatformSite, type PublicPlans } from '../worker/platformLayout';

const CHANNEL = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_UPDATE_CHANNEL
  ?? (typeof process !== 'undefined' ? process.env.VITE_UPDATE_CHANNEL : undefined);
export const LEGAL_SITE = CHANNEL === 'test' ? 'https://interlockingblockbuilders.co.ke' : 'https://denso.co.ke';

export type LegalSlug = 'terms' | 'privacy' | 'license';

export const LEGAL_PAGES: { slug: LegalSlug; title: string; file: string; description: string }[] = [
  { slug: 'terms', title: 'Terms of Use', file: 'TERMS.md', description: 'The terms for using the Denso apps.' },
  { slug: 'privacy', title: 'Privacy Policy', file: 'PRIVACY.md', description: 'How the Denso apps collect, use and protect personal data.' },
  { slug: 'license', title: 'License Agreement', file: 'LICENSE', description: 'The commercial software license for the Denso apps.' },
];

export function isLegalSlug(value: string): value is LegalSlug {
  return LEGAL_PAGES.some((p) => p.slug === value);
}

const BOLD_MARK = '**';
const MD_TITLE = '# ';
const MD_HEADING = '## ';
const MD_ITEM = '- ';
const VERSION_PREFIX = 'Version ';
/** LICENSE lines indented by this much (the contact address) keep their line breaks. */
const INDENT = '  ';
/** split() with one capture group puts the matches at the odd positions. */
const SPLIT_STRIDE = 2;

// A web address, a www. name or an email address; a trailing full stop or bracket is left out.
// Matches "https://a.b/c" (not the "." after it), "www.odpc.go.ke", "me@x.com"; rejects "odpc" and "a@b".
// https://regex101.com/?regex=%28https%3A%5C%2F%5C%2F%5B%5E%5Cs%29%5D%2B%5B%5E%5Cs%29.%2C%3B%5D%7Cwww%5C.%5Ba-z0-9.-%5D%2B%5C.%5Ba-z%5D%7B2%2C%7D%7C%5BA-Za-z0-9._%25%2B-%5D%2B%40%5BA-Za-z0-9.-%5D%2B%5C.%5BA-Za-z%5D%7B2%2C%7D%29&testString=see%20https%3A%2F%2Fa.b%2Fc.%20or%20www.odpc.go.ke%20or%20me%40x.com
const LINK = /(https:\/\/[^\s)]+[^\s).,;]|www\.[a-z0-9.-]+\.[a-z]{2,}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;

// A **bold** run, kept by split. Matches "**bold**" in "plain **bold** text"; rejects "**" and "*one*".
// https://regex101.com/?regex=%28%5C%2A%5C%2A%5B%5E%2A%5D%2B%5C%2A%5C%2A%29&testString=plain%20%2A%2Abold%2A%2A%20text
const BOLD = /(\*\*[^*]+\*\*)/g;

// A LICENSE section heading between two ===== rules; captures the heading line.
// Matches "\n==========\n3. FEES\n==========\n"; rejects a single rule line with no heading under it.
// https://regex101.com/?regex=%5Cn%3D%7B10%2C%7D%5Cn%28%5B%5E%5Cn%5D%2B%29%5Cn%3D%7B10%2C%7D%5Cn&testString=x%0A%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%0A3.%20FEES%0A%3D%3D%3D%3D%3D%3D%3D%3D%3D%3D%0A
const LICENSE_HEADING = /\n={10,}\n([^\n]+)\n={10,}\n/g;

// Windows line ends. Matches the "\r" in "a\r\nb"; rejects "a\nb".
// https://regex101.com/?regex=%5Cr&testString=a%0D%0Ab
const CARRIAGE_RETURN = /\r/g;

// Line breaks at the start or end of a block. Matches "\n\n" in "\n\ntext\n"; rejects the middle "\n" of "a\nb".
// https://regex101.com/?regex=%5E%5Cn%2B%7C%5Cn%2B%24&testString=%0A%0Atext%0A
const EDGE_BREAKS = /^\n+|\n+$/g;

// A blank line (spaces allowed), which ends a paragraph. Matches "\n  \n" in "one\n  \ntwo"; rejects "one\ntwo".
// https://regex101.com/?regex=%5Cn%5B%20%5Ct%5D%2A%5Cn&testString=one%0A%20%20%0Atwo
const BLANK_LINE = /\n[ \t]*\n/;

// A lettered item's start. Matches "  (a) install"; rejects "install (a)" and "(ab)".
// https://regex101.com/?regex=%5E%5Cs%2A%5C%28%5Ba-z%5D%5C%29&testString=%20%20%28a%29%20install
const LETTER_ITEM = /^\s*\([a-z]\)/;

// A numbered heading; captures the number and the words. Matches "3. WHAT A PAID LICENSE ALLOWS"; rejects "WHAT 3".
// https://regex101.com/?regex=%5E%28%5Cd%2B%29%5C.%5Cs%2B%28.%2A%29%24&testString=3.%20WHAT%20A%20PAID%20LICENSE%20ALLOWS
const NUMBERED = /^(\d+)\.\s+(.*)$/;

function linkHref(text: string): string {
  if (text.includes('@')) return `mailto:${text}`;
  if (text.startsWith('www.')) return `https://${text}`;
  return text;
}

function linked(text: string): string {
  // split with one capture group: even pieces are plain text, odd pieces are the matched links.
  return text
    .split(LINK)
    .map((piece, i) => (i % SPLIT_STRIDE === 0 ? escapeHtml(piece) : `<a href="${escapeHtml(linkHref(piece))}">${escapeHtml(piece)}</a>`))
    .join('');
}

/** Escaped text with **bold**, web addresses and email addresses made into links. */
function inline(text: string): string {
  return text
    .split(BOLD)
    .map((part) => {
      const bold = part.startsWith(BOLD_MARK) && part.endsWith(BOLD_MARK) && part.length > BOLD_MARK.length * SPLIT_STRIDE;
      return bold ? `<strong>${linked(part.slice(BOLD_MARK.length, -BOLD_MARK.length))}</strong>` : linked(part);
    })
    .join('');
}

export interface LegalDoc {
  title: string;
  version: string;
  bodyHtml: string;
}

type MdBlock = { kind: 'title' | 'version' | 'h2' | 'p'; text: string } | { kind: 'ul'; items: string[] };

/** The part of Markdown TERMS.md and PRIVACY.md use: # title, ## headings, "- " lists, paragraphs. */
export function markdownDoc(source: string): LegalDoc {
  const blocks = source
    .split('\n')
    .map((raw) => raw.trim())
    .filter(Boolean)
    .reduce<MdBlock[]>((acc, line) => {
      const last = acc[acc.length - 1];
      if (line.startsWith(MD_ITEM)) {
        const item = line.slice(MD_ITEM.length);
        if (last?.kind === 'ul') last.items.push(item);
        else acc.push({ kind: 'ul', items: [item] });
      } else if (line.startsWith(MD_TITLE)) {
        acc.push({ kind: 'title', text: line.slice(MD_TITLE.length) });
      } else if (line.startsWith(MD_HEADING)) {
        acc.push({ kind: 'h2', text: line.slice(MD_HEADING.length) });
      } else if (line.startsWith(VERSION_PREFIX) && !acc.some((b) => b.kind === 'version')) {
        acc.push({ kind: 'version', text: line });
      } else {
        acc.push({ kind: 'p', text: line });
      }
      return acc;
    }, []);
  const textOf = (kind: 'title' | 'version') => {
    const hit = blocks.find((b) => b.kind === kind);
    return hit && 'text' in hit ? hit.text : '';
  };
  const bodyHtml = blocks
    .map((b) => {
      if (b.kind === 'ul') return `<ul>${b.items.map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`;
      if (b.kind === 'h2') return `<h2>${inline(b.text)}</h2>`;
      if (b.kind === 'p') return `<p>${inline(b.text)}</p>`;
      return '';
    })
    .filter(Boolean)
    .join('\n');
  return { title: textOf('title'), version: textOf('version'), bodyHtml };
}

/** "3. WHAT A PAID LICENSE ALLOWS" -> "3. What a paid license allows". */
function sentenceCase(heading: string): string {
  const match = NUMBERED.exec(heading);
  const words = (match ? match[2] : heading).toLowerCase();
  const capped = words.charAt(0).toUpperCase() + words.slice(1);
  return match ? `${match[1]}. ${capped}` : capped;
}

/** Lettered items: each starts with "(x)", the indented lines below continue it. */
function letteredItems(lines: string[]): string[] {
  return lines.reduce<string[]>((items, line) => {
    if (LETTER_ITEM.test(line) || !items.length) return [...items, line.trim()];
    return [...items.slice(0, -1), `${items[items.length - 1]} ${line.trim()}`];
  }, []);
}

/** One paragraph block of LICENSE as HTML. */
function licenseBlock(block: string): string {
  const lines = block.split('\n');
  const first = lines[0];
  if (first.startsWith(MD_HEADING)) return `<h2>${escapeHtml(sentenceCase(first.slice(MD_HEADING.length).trim()))}</h2>`;
  if (LETTER_ITEM.test(first)) {
    return `<ol class="letters">${letteredItems(lines).map((it) => `<li>${inline(it)}</li>`).join('')}</ol>`;
  }
  if (first.startsWith(INDENT)) return `<p>${lines.map((l) => inline(l.trim())).join('<br>')}</p>`;
  return `<p>${inline(lines.map((l) => l.trim()).join(' '))}</p>`;
}

/**
 * LICENSE is plain text (it also goes into the Windows installer): a title block, then numbered
 * sections between ===== lines, paragraphs split by blank lines, and "(a)" lettered items.
 */
export function licenseDoc(source: string): LegalDoc {
  const blocks = `\n${source.replace(CARRIAGE_RETURN, '')}\n`
    .replace(LICENSE_HEADING, (_, heading: string) => `\n\n${MD_HEADING}${heading.trim()}\n\n`)
    .split(BLANK_LINE)
    .map((b) => b.replace(EDGE_BREAKS, ''))
    .filter((b) => b.trim());
  const [titleBlock = '', ...rest] = blocks;
  const [heading = 'License Agreement', ...subtitle] = titleBlock.split('\n').map((l) => l.trim());
  // "COMMERCIAL SOFTWARE LICENSE AGREEMENT" -> "Commercial Software License Agreement"
  const title = heading.toLowerCase().split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  const sub = subtitle.length ? `<p class="sub">${inline(subtitle.join(' '))}</p>\n` : '';
  return { title, version: '', bodyHtml: sub + rest.map(licenseBlock).join('\n') };
}

const LEGAL_CSS = `
.legal{display:grid;gap:24px;grid-template-columns:minmax(0,1fr);align-items:start}
@media (min-width:62rem){.legal{grid-template-columns:15rem minmax(0,44rem)}.toc{position:sticky;top:76px}}
.toc{border:1px solid var(--line);border-radius:14px;padding:12px 16px;background:var(--card);font-size:14px}
.toc summary{font-weight:700;cursor:pointer}.toc ol{margin:8px 0 0;padding-left:0;list-style:none}.toc li{margin:0 0 4px}.toc a{text-decoration:none;color:var(--text)}.toc a:hover{text-decoration:underline}
@media (min-width:62rem){.toc summary{pointer-events:none;cursor:default}}
.doc{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:28px 24px 32px;min-width:0}
@media (max-width:40rem){.doc{border-radius:0;border-inline:0;margin-inline:-16px;padding-inline:16px}}
.doc h1{margin:0 0 4px;font-size:1.75rem}.doc h2{font-size:1.15rem;margin:28px 0 6px;scroll-margin-top:76px}.doc p,.doc li{margin:0 0 10px;overflow-wrap:anywhere}
.doc ul,.doc ol{padding-left:1.4rem;margin:0 0 12px}.doc ol.letters{list-style:none;padding-left:0}
.version{color:var(--muted);font-size:.9rem;margin:0 0 20px}.sub{color:var(--muted)}
.pills{display:flex;gap:6px;overflow-x:auto;margin:0 0 16px;scrollbar-width:none}.pills a{flex:0 0 auto;white-space:nowrap;padding:6px 12px;border-radius:999px;border:1px solid var(--line);color:var(--muted);text-decoration:none;font-size:14px}
.pills a[aria-current=page]{background:var(--text);border-color:var(--text);color:var(--bg)}
.owner{margin-top:28px;color:var(--muted);font-size:.875rem}`;

/** The headings of a page's body get ids, and a list of them goes beside the page. */
function withSections(bodyHtml: string): { body: string; toc: string } {
  const titles: string[] = [];
  const body = bodyHtml.replace(/<h2>(.*?)<\/h2>/g, (_m, inner: string) => {
    titles.push(inner);
    return `<h2 id="s${titles.length}">${inner}</h2>`;
  });
  const toc = titles.length
    ? `<aside><details class="toc" open><summary>On this page</summary><ol>${titles.map((t, i) => `<li><a href="#s${i + 1}">${t.replace(/<[^>]*>/g, '')}</a></li>`).join('')}</ol></details></aside>`
    : '';
  return { body, toc };
}

/** Who the page is shown with: the platform's settings and plans (for the trial button). Without them the frame still works. */
export interface LegalFrame {
  site: PlatformSite | null;
  plans: PublicPlans | null;
}

/** One complete legal page on the platform's shared frame. Links between the pages are relative to `base` ("" or "/legal"). */
export function legalPageHtml(slug: LegalSlug, doc: LegalDoc, base = '', frame: LegalFrame = { site: null, plans: null }): string {
  const page = LEGAL_PAGES.find((p) => p.slug === slug) ?? LEGAL_PAGES[0];
  const pills = LEGAL_PAGES.map(
    (p) => `<a href="${base}/${p.slug}"${p.slug === slug ? ' aria-current="page"' : ''}>${escapeHtml(p.title)}</a>`,
  ).join('');
  const { body: sectioned, toc } = withSections(doc.bodyHtml);
  const body = `<div class="legal">
${toc}
<article class="doc">
<nav class="pills" aria-label="Legal">${pills}</nav>
<h1>${escapeHtml(doc.title || page.title)}</h1>
${doc.version ? `<p class="version">${escapeHtml(doc.version)}</p>` : ''}
${sectioned}
<p class="owner">Dennis Kimanthi Gitonga, trading as Codensons, Kenya. ${linked('kimanthidennis02@gmail.com')}, +254 743 952 173.</p>
</article>
</div>`;
  return platformPage({
    title: `${page.title} | Denso`, description: page.description, path: `/${slug}`, siteUrl: LEGAL_SITE,
    site: frame.site, plans: frame.plans, body, extraHead: `<style>${LEGAL_CSS}</style>`, linkBase: LEGAL_SITE,
  });
}

/** The parsed text of a page (written next to its page so the Worker can draw it on the live frame). */
export function legalDoc(slug: LegalSlug, source: string): LegalDoc {
  return slug === 'license' ? licenseDoc(source) : markdownDoc(source);
}

/** The page for a slug from its source file's text. */
export function buildLegalPage(slug: LegalSlug, source: string, base = ''): string {
  return legalPageHtml(slug, legalDoc(slug, source), base);
}
