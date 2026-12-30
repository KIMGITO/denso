// Sections the platform's public pages share (redesign 2026-12-30, from the owner's mock-ups):
// the line of ticks under a button, the four moments of a day, and the closing green band.
// Every claim passed in is something the app does today. No scripts.
import { escapeHtml } from '../src/render';
import { PlatformSite, PublicPlans, trialHref, trialLabel, whatsappHref } from './platformLayout';
import { icon, IconName } from './platformArt';

/** Ticked short lines, e.g. under the main button. */
export function checkList(items: string[]): string {
  return items.length ? `<ul class="checks">${items.map((t) => `<li>${icon('checkCircle', 'md')}${escapeHtml(t)}</li>`).join('')}</ul>` : '';
}

/** The short promises under a main button; the trial one only while the trial is on. */
export function trialChecks(plans: PublicPlans | null): string[] {
  const trial = plans?.trial_enabled && trialHref(plans) !== '/plans';
  return [...(trial ? ['Nothing to pay during the trial'] : []), 'Works offline', 'Phone, tablet or computer'];
}

export interface Moment { icon: IconName; when: string; title: string; text: string }

/** Four moments of a day in a row (a column on phones), joined by a dotted line. */
export function dayTimeline(moments: Moment[]): string {
  return `<ol class="day">${moments.map((m) => `<li><span class="day-ic">${icon(m.icon, 'xxl')}</span><div><p class="day-when">${escapeHtml(m.when)}</p><h3>${escapeHtml(m.title)}</h3><p>${escapeHtml(m.text)}</p></div></li>`).join('')}</ol>`;
}

/** The main button and the plans link side by side. */
export function goButtons(plans: PublicPlans | null, big = true): string {
  return `<div class="go"><a class="btn${big ? ' big' : ''}" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)} ${icon('arrow', 'md')}</a><a class="link-arrow" href="/plans">See plans ${icon('arrow', 'sm')}</a></div>`;
}

/** The closing dark green band: a heading, a line, the main button and WhatsApp when a number is set. */
export function ctaBand(o: { plans: PublicPlans | null; site: PlatformSite | null; heading: string; text: string; waText: string; id?: string; button?: string }): string {
  const wa = whatsappHref(o.site, o.waText);
  return `<section class="cta-band"${o.id ? ` aria-labelledby="${o.id}"` : ''}>
  <div class="cta-text"><h2${o.id ? ` id="${o.id}"` : ''}>${escapeHtml(o.heading)}</h2><p>${escapeHtml(o.text)}</p></div>
  <div class="cta-go"><div class="cta-btns"><a class="btn big" href="${escapeHtml(trialHref(o.plans))}">${o.button ?? trialLabel(o.plans)} ${icon('arrow', 'md')}</a>${wa ? `<a class="btn ghost-light" href="${escapeHtml(wa)}">${icon('chat', 'md')} Ask us on WhatsApp</a>` : '<a class="link-arrow" href="/plans">See plans ' + icon('arrow', 'sm') + '</a>'}</div>
  ${checkList(trialChecks(o.plans))}</div>
</section>`;
}

export const SECTION_CSS = `.go{display:flex;flex-wrap:wrap;align-items:center;gap:16px 30px;margin-top:30px}
.eyebrow{display:block;font-size:14px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--btn);margin:0 0 4px}
.day{list-style:none;padding:28px 24px;margin:36px 0 0;display:grid;gap:22px;grid-template-columns:minmax(0,1fr);background:var(--mint);border-radius:24px;position:relative}
.day li{display:grid;grid-template-columns:64px minmax(0,1fr);gap:16px;align-items:start;align-content:start;position:relative;text-align:left}
.day-ic{width:64px;height:64px;border-radius:50%;background:var(--card);color:var(--green);display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px var(--mint-line);position:relative;z-index:1}
.day li:not(:last-child)::before{content:"";position:absolute;left:31px;top:64px;bottom:-22px;border-left:2px dashed var(--mint-line)}
.day-when{margin:6px 0 0;font-size:14px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--btn)}
.day h3{font-size:1.3rem;margin:2px 0 4px}.day p{margin:0;color:var(--muted);font-size:16px}
@media (min-width:56rem){.day{grid-template-columns:repeat(4,minmax(0,1fr));padding:36px 28px;gap:28px}
  .day li{grid-template-columns:minmax(0,1fr);justify-items:center;text-align:center}.day-ic{width:96px;height:96px}.day-ic .ic{width:40px;height:40px}
  .day li:not(:last-child)::before{left:calc(50% + 56px);right:calc(-50% + 42px);top:48px;bottom:auto;border-left:0;border-top:2px dashed var(--mint-line)}}
.cta-band{background:var(--deep);color:#fff;border-radius:28px;padding:44px 32px;margin-top:72px;display:grid;gap:24px 48px;align-items:center;grid-template-columns:minmax(0,1fr);position:relative;overflow:hidden}
.cta-band::after{content:"";position:absolute;right:-90px;top:-90px;width:320px;height:320px;border-radius:50%;background:rgba(255,255,255,.05)}
@media (min-width:56rem){.cta-band{grid-template-columns:minmax(0,1fr) auto;padding:52px 56px}}
.cta-band h2{color:#fff;margin:0 0 10px}.cta-band p{margin:0;color:#cfe7d6;font-size:1.12rem;max-width:34rem}
.cta-go{position:relative;z-index:1}.cta-btns{display:flex;flex-wrap:wrap;gap:12px 18px;align-items:center}
.cta-band .link-arrow{color:#fff}.cta-band .checks{color:#cfe7d6}.cta-band .checks .ic{color:#6fdc95}
.btn.ghost-light{background:transparent;box-shadow:inset 0 0 0 2px rgba(255,255,255,.7)}.btn.ghost-light:hover{background:rgba(255,255,255,.1)}`;
