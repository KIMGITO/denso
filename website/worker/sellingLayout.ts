// The layout of the platform's selling pages (owner, 2026-12-31): /features and every business page.
// A heading with the page's picture, then one section per selling point (what it is called when people
// search for it, a heading that says what it does, two paragraphs: the situation, then how the app
// handles it, a few plain facts and a picture), the kinds of business, questions and a closing picture
// with the trial button. Same cream, type and green as the other pages; no boxed cards and no dot
// separators: text and pictures sit on the page. Pictures with their own background get a soft
// edge (`soft`), so no rectangle shows. Each section names the code that proves it (`proof`).
import { escapeHtml } from '../src/render';
import { BUSINESS_PAGES, HeaderSpec, PlatformSite, PublicPlans, brandName, platformPage, trialHref, trialLabel } from './platformLayout';
import { art, icon } from './platformArt';

export interface SellSection {
  /** Anchor, so search results and the jump list can link straight to it. */
  id: string;
  /** What the feature is called when people search for it. */
  name: string;
  /** What it does for the business. */
  title: string;
  /** Two paragraphs: the situation in a business, then how the app handles it. */
  text: string[];
  points: string[];
  pic: string;
  alt: string;
  /** The picture has its own background: fade its edges on the page. */
  soft?: boolean;
  more?: { href: string; label: string };
  proof: string;
}

export interface Question { q: string; a: string }

export interface SellingPage {
  path: string;
  title: string;
  description: string;
  /** The page's name in the breadcrumb. */
  crumb: string;
  /** The small line above the heading, the words people search with. */
  eyebrow: string;
  /** The heading: its first part, then the part shown in green. */
  h1: [string, string];
  lead: string;
  hero: { pic: string; alt: string; soft?: boolean };
  sections: SellSection[];
  questions: Question[];
  questionsHeading: string;
  /** Show the list of sections under the heading (the features page). */
  jump?: boolean;
  /** A line before the kinds of business, e.g. a link to every feature. */
  more?: { text: string; href: string; label: string };
  header?: HeaderSpec;
  featureList?: string[];
}

/** Page text, escaped, with names that must not break at their hyphen kept on one line.
 * Matches whole words only: "pay by M-Pesa" wraps "M-Pesa"; "M-Pesas" and "XM-Pesa" are left alone.
 * Try it: https://regex101.com/?regex=%5Cb(M-Pesa%7CWi-Fi)%5Cb&testString=pay%20by%20M-Pesa%20or%20Wi-Fi */
export const words = (t: string) => escapeHtml(t).replace(/\b(M-Pesa|Wi-Fi|double-entry|Low-stock|low-stock|e-mail)\b/g, '<span class="nw">$1</span>');

export const SELL_CSS = `
body{background:#fbf8f0}
.nw{white-space:nowrap}
.fx{max-width:1216px;margin:0 auto;padding:0 32px}
.fx .eb{display:block;font-size:15px;font-weight:600;letter-spacing:.06em;color:#2a9a48}
.f-hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:24px 40px;align-items:center;padding-top:40px}
.f-hero h1{font-size:54px;line-height:60px;font-weight:700;letter-spacing:-.025em;color:#0d3a22;overflow-wrap:break-word}.f-hero h1 .eb{margin-bottom:12px}
.f-hero h1 em{font-style:normal;color:#1f8f47}
.f-hero .lead{margin-top:18px;font-size:19px;line-height:29px;color:#26332b;max-width:520px}
.soft{-webkit-mask-image:radial-gradient(closest-side,#000 72%,transparent 100%);mask-image:radial-gradient(closest-side,#000 72%,transparent 100%)}
.f-hero .soft{-webkit-mask-image:radial-gradient(farthest-side,#000 70%,transparent 100%);mask-image:radial-gradient(farthest-side,#000 70%,transparent 100%)}
.f-go{display:flex;flex-wrap:wrap;align-items:center;gap:14px 30px;margin-top:28px}
.f-go .try{display:inline-flex;align-items:center;gap:16px;height:54px;padding:0 28px;border-radius:999px;background:#0e6b3a;color:#fff;text-decoration:none;font-size:18px;font-weight:600;white-space:nowrap}.f-go .try:hover{background:#0a5a30}
.f-go .see{display:inline-flex;align-items:center;gap:10px;color:#0e5a32;text-decoration:none;font-size:18px;font-weight:600}
.f-jump{list-style:none;padding:18px 0 0;margin:36px 0 0;border-top:1px solid #e6ddcb;font-size:15px;line-height:30px}
.f-jump,.f-kinds ul{display:flex;flex-wrap:wrap;gap:6px 26px}
.f-jump a{color:#2e3a33;text-decoration:none}.f-jump a:hover{color:#13803f;text-decoration:underline}
.f-sec{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:24px 56px;align-items:center;padding:44px 0;scroll-margin-top:16px}
.f-sec+.f-sec{border-top:1px solid #ece3d1}
.f-hero+.f-sec{margin-top:24px}
.f-sec:nth-of-type(even) .art{order:2}
.f-sec h2{margin-top:8px;font-size:36px;line-height:42px;font-weight:700;letter-spacing:-.02em;color:#121f17}
.f-sec p{margin-top:12px;font-size:17.5px;line-height:28px;color:#26332b}
.f-sec ul{list-style:none;padding:0;margin:18px 0 0;display:grid;gap:10px}
.f-sec li{display:flex;gap:12px;align-items:flex-start;font-size:16.5px;line-height:24px;color:#15241b}.f-sec li .ic{color:#1f8f47;margin-top:2px}
.f-sec .more{display:inline-flex;align-items:center;gap:8px;margin-top:18px;font-size:17px;font-weight:600;color:#13803f;text-decoration:none}
.f-sec .art{width:100%}
.f-more{padding:36px 0 0;border-top:1px solid #ece3d1;font-size:18px;line-height:28px;color:#26332b}.f-more a{color:#13803f;font-weight:600}
.f-kinds{padding:40px 0 8px;border-top:1px solid #ece3d1}
.f-more+.f-kinds{border-top:0;padding-top:28px}
.f-kinds h2,.f-qs>h2{font-size:28px;line-height:34px;font-weight:700;letter-spacing:-.015em;color:#121f17}
.f-kinds ul{list-style:none;padding:0;margin:14px 0 0;font-size:17px;line-height:28px}.f-kinds a{color:#13803f;font-weight:500}
.f-qs{padding:40px 0 8px}
.f-qs ul{list-style:none;padding:0;margin:10px 0 0}.f-qs li{padding:16px 0;border-bottom:1px solid #ecdfc9}.f-qs li:last-child{border-bottom:0}
.f-qs h3{font-size:19px;line-height:26px;font-weight:600;color:#15241b}.f-qs p{margin-top:6px;font-size:16px;line-height:25px;color:#2e3a33;max-width:820px}
.f-end{position:relative;margin-top:36px}
.f-end .art{width:100%}
.f-end .fx-end{position:absolute;left:max(32px,calc((100% - 1216px) / 2 + 32px));top:50%;transform:translateY(-50%);max-width:440px}
.f-end h2{font-size:40px;line-height:46px;font-weight:700;letter-spacing:-.02em;color:#0d3a22}
.f-end p{margin-top:12px;font-size:18px;line-height:27px;color:#26332b}
@media (max-width:1199px){
  .fx{padding:0 33px}
  .f-hero{grid-template-columns:minmax(0,1fr);padding-top:32px}.f-hero h1{font-size:46px;line-height:52px}.f-hero .art{max-width:min(760px,100%)}
  .f-sec{gap:20px 36px;padding:36px 0}.f-sec h2{font-size:30px;line-height:36px}.f-sec p{font-size:16.5px;line-height:26px}
  .f-end .fx-end{left:33px;max-width:340px}.f-end h2{font-size:30px;line-height:36px}.f-end p{font-size:16px;line-height:24px}}
@media (max-width:899px){
  .f-sec{grid-template-columns:minmax(0,1fr)}.f-sec .art,.f-sec:nth-of-type(even) .art{order:-1;max-width:min(620px,100%)}
  .f-end{display:flex;flex-direction:column-reverse}.f-end .fx-end{position:static;transform:none;max-width:none;padding:0 33px 24px}}
@media (max-width:699px){
  .fx{padding:0 20px}
  .f-hero{padding-top:20px;gap:18px}.f-hero h1{font-size:34px;line-height:40px}.f-hero h1 .eb{font-size:13px;margin-bottom:8px}.f-hero .lead{font-size:16px;line-height:25px;margin-top:12px}
  .f-go{flex-direction:column;align-items:stretch;gap:12px}.f-go .try{justify-content:center;height:50px;font-size:17px;white-space:normal;text-align:center}.f-go .see{justify-content:center}
  .f-jump{margin-top:24px;font-size:14px;line-height:28px;gap:4px 18px}
  .f-sec{padding:28px 0}
  .f-sec h2{font-size:26px;line-height:32px}.f-sec p{font-size:16px;line-height:25px}.f-sec li{font-size:15.5px}
  .f-more{font-size:16px;line-height:25px}
  .f-kinds h2,.f-qs>h2{font-size:23px;line-height:29px}.f-kinds ul{font-size:15.5px;gap:4px 18px}
  .f-end .fx-end{padding:0 20px 24px}.f-end h2{font-size:28px;line-height:34px}}`;

const ld = (data: object) => `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;

/** One selling page: heading and picture, the sections, the kinds of business, questions, the closing picture. */
export function sellingPageHtml(p: SellingPage, plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const tick = icon('check', 'sm');
  const go = () => `<div class="f-go"><a class="try" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)} ${icon('arrow', 'md')}</a><a class="see" href="/plans">See Plans ${icon('chevronRight', 'sm')}</a></div>`;
  const section = (f: SellSection) => `<section class="f-sec" id="${f.id}" aria-labelledby="${f.id}-h">
  ${art(f.pic, f.alt, f.soft ? 'soft' : '')}
  <div><span class="eb">${escapeHtml(f.name)}</span><h2 id="${f.id}-h">${words(f.title)}</h2>${f.text.map((t) => `<p>${words(t)}</p>`).join('')}
    <ul>${f.points.map((x) => `<li>${tick}<span>${words(x)}</span></li>`).join('')}</ul>
    ${f.more ? `<a class="more" href="${escapeHtml(f.more.href)}">${escapeHtml(f.more.label)} ${icon('arrow', 'sm')}</a>` : ''}</div>
</section>`;
  const kinds = BUSINESS_PAGES.filter((b) => b.path !== p.path);
  const body = `
<div class="fx">
<section class="f-hero" aria-labelledby="top">
  <div>
    <h1 id="top"><span class="eb">${escapeHtml(p.eyebrow)}</span>${words(p.h1[0])} <em>${words(p.h1[1])}</em></h1>
    <p class="lead">${words(p.lead)}</p>
    ${go()}
  </div>
  ${art(p.hero.pic, p.hero.alt, p.hero.soft ? 'soft' : '', true)}
</section>
${p.jump ? `<nav aria-label="On this page"><ul class="f-jump">${p.sections.map((f) => `<li><a href="#${f.id}">${escapeHtml(f.name)}</a></li>`).join(' ')}</ul></nav>` : ''}
${p.sections.map(section).join('\n')}
${p.more ? `<p class="f-more">${words(p.more.text)} <a href="${escapeHtml(p.more.href)}">${escapeHtml(p.more.label)}</a></p>` : ''}
<section class="f-kinds" aria-labelledby="kinds"><h2 id="kinds">${p.path === '/features' ? 'Made for your kind of business' : 'Other kinds of business'}</h2>
  <ul>${kinds.map((b) => `<li><a href="${escapeHtml(b.path)}">${escapeHtml(b.label)}</a></li>`).join(' ')}</ul></section>
<section class="f-qs" aria-labelledby="qs"><h2 id="qs">${escapeHtml(p.questionsHeading)}</h2>
  <ul>${p.questions.map((q) => `<li><h3>${words(q.q)}</h3><p>${words(q.a)}</p></li>`).join('')}</ul>
  <p><a href="/help">More questions and answers</a></p></section>
</div>
<section class="f-end" aria-labelledby="close">
  ${art('f-closing-band', 'A shop owner opening her shop in the morning with a tablet under her arm')}
  <div class="fx-end"><h2 id="close">Start selling today</h2><p>Add your first products and make your first sale in minutes.</p>${go()}</div>
</section>`;
  const head = [
    ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [[name, '/'], [p.crumb, p.path]]
      .map(([label, path], i) => ({ '@type': 'ListItem', position: i + 1, name: label, item: `${siteUrl}${path}` })) }),
    ld({ '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: p.questions.map((q) => ({ '@type': 'Question', name: q.q, acceptedAnswer: { '@type': 'Answer', text: q.a } })) }),
    `<link rel="preload" as="image" href="/platform/art/${escapeHtml(p.hero.pic)}.webp" fetchpriority="high">`,
    `<style>${SELL_CSS}</style>`,
  ].join('\n');
  return platformPage({
    title: p.title, description: p.description, path: p.path, siteUrl, site, plans, body, extraHead: head, header: p.header,
    featureList: p.featureList ?? p.sections.map((f) => `${f.name}: ${f.title}`),
  });
}
