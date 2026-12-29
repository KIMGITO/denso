// The platform's home page (denso.co.ke/), plan docs/superpowers/plans/2026-12-08-landing-page-sell-online.md,
// reworked after the website review of 2026-12-29: the name is "Denso POS", the title carries the
// words owners search for (POS, M-Pesa, eTIMS), the day is told as one day at Mama Ciku's Kitchen
// with a screen for each moment, the add-on fees live on /plans, and the page ends with an
// invitation (trial and WhatsApp). Every price, plan name, trial and late-payment day comes from
// get_public_plans; every claim is something the app does today. No scripts.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { PlatformSite, PublicPlans, brandName, cheapestPlan, platformPage, planWith, subsByPrice, trialHref, trialLabel, whatsappHref } from './platformLayout';
import { kraText, latePaymentText, planGrid, PLAN_CSS } from './planCards';
import { PICTURE_CSS, receipt, storePicture } from './homePictures';
import { dayStory, SCREEN_CSS, tillScreen } from './homeScreens';

const money = (n: number) => formatPrice('KSh', n);

function faq(plans: PublicPlans): { q: string; a: string }[] {
  const days = plans.trial_enabled ? plans.trial_days : 0;
  const cheap = cheapestPlan(plans);
  const biggest = subsByPrice(plans).reduce((n, p) => Math.max(n, p.max_branches), 0);
  const cost = cheap?.monthly_price != null
    ? `Plans start at ${money(Number(cheap.monthly_price))} a month${cheap.annual_price != null ? `, or ${money(Number(cheap.annual_price))} a year` : ''}. `
    : '';
  return [
    { q: 'How much does it cost, and can I try it first?', a: `${cost}${days ? `You can try every part of the app free for ${days} days and pay nothing during the trial.` : 'Choose a plan on the plans page.'}` },
    { q: 'What kind of business is it for?', a: `Shops, mini-marts, restaurants, salons, pharmacies, hardware stores and other businesses that sell over a counter${biggest > 1 ? `, from one branch up to ${biggest} branches` : ''}.` },
    { q: 'Which payments does it take?', a: 'Cash, M-Pesa, Airtel Money, card and bank, and you can switch off any you don\'t use. M-Pesa and Airtel Money sales need the transaction code, so each payment can be matched to the statement. Regular customers can buy on credit and pay later.' },
    { q: 'Does it work without internet, and on which devices?', a: 'Cash and mobile money sales are kept on the device and sent when the connection is back; credit sales wait for it. It runs on Android phones and tablets, Windows and Linux computers and any web browser, and prints to Bluetooth and network receipt printers.' },
    { q: 'How does it work with KRA and eTIMS?', a: kraText(plans) },
    { q: 'Who can see my records?', a: 'Only your business. Each staff member sees only what their role allows, and the database enforces this as well as the app.' },
    { q: 'What happens if I stop paying?', a: `${latePaymentText(plans)} Moving to a smaller plan never deletes your records.` },
  ];
}

const HOME_CSS = `.band{background:var(--band);color:var(--band-text);box-shadow:0 0 0 100vmax var(--band);clip-path:inset(0 -100vmax);padding-block:28px 64px}
.band .lead{color:#3a3014}.band a:not(.btn){color:#141414}
.hero{display:grid;gap:40px;align-items:center;grid-template-columns:minmax(0,1fr)}
@media (min-width:56rem){.hero{grid-template-columns:minmax(0,1.25fr) minmax(0,.85fr)}}
.hero .from{font-size:1.35rem;font-weight:800;letter-spacing:-.01em;margin:14px 0 0;color:#141414}
.hero .go{display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;margin-top:28px}.hero .go a:not(.btn){font-weight:700}
.hero .fine{font-size:15px;margin-top:14px;color:#3a3014}
.site{background:var(--soft);box-shadow:0 0 0 100vmax var(--soft);clip-path:inset(0 -100vmax);padding-block:64px;display:grid;gap:36px 56px;grid-template-columns:minmax(0,1fr);align-items:center}
@media (min-width:56rem){.site{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr)}}
@media (max-width:55.99rem){.site .store-pic{order:-1}}
.site p{max-width:34rem;margin:0 0 14px}.site .cost{font-weight:700}
.invite{background:var(--band);color:var(--band-text);box-shadow:0 0 0 100vmax var(--band);clip-path:inset(0 -100vmax);padding-block:56px;margin-top:64px;text-align:center}
.invite h2{font-size:clamp(1.8rem,4.4vw,2.8rem)}.invite p{margin:0 auto 24px;max-width:32rem;color:#3a3014;font-size:1.1rem}
.invite .go{display:flex;flex-wrap:wrap;gap:12px;justify-content:center}
.btn.wa{background:transparent!important;color:#141414!important;box-shadow:inset 0 0 0 2px #141414}.btn.wa:hover{background:#141414!important;color:#fff!important}
.more{margin-top:28px}.sect + .site{margin-top:64px}
.qs{max-width:44rem;margin-top:16px}.qs details{padding-block:10px;border-bottom:1px solid var(--line)}
.qs summary{cursor:pointer;font-weight:700;font-size:1.05rem;list-style:none;display:flex;justify-content:space-between;gap:16px}.qs summary::-webkit-details-marker{display:none}
.qs summary::after{content:"+";font-weight:400;font-size:1.3rem;line-height:1;color:var(--muted)}.qs details[open] summary::after{content:"\\2212"}
.qs details p{margin:8px 0 0;color:var(--muted)}`;

export function homePageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const subs = plans.plans.filter((p) => p.kind !== 'perpetual');
  const days = plans.trial_enabled ? plans.trial_days : 0;
  const cheap = cheapestPlan(plans);
  const from = cheap?.monthly_price != null ? money(Number(cheap.monthly_price)) : null;
  const questions = faq(plans);
  const wa = whatsappHref(site, `Hello, I would like to know more about ${name}.`);
  const store = planWith(plans, 'online_store');
  // Search words owners use (website review 2026-12-29): POS, M-Pesa, eTIMS, Kenya.
  const title = `${name}: M-Pesa & eTIMS Till for Kenyan Shops`;
  const description = `Sell, track stock and match M-Pesa at closing. Keeps selling offline, on Android, Windows or any browser.${from ? ` From ${from} a month.` : ''}${days ? ` Try it free for ${days} days.` : ''}`;
  const body = `
<section class="band"><div class="hero">
  <div>
    <h1>Close the day knowing every shilling.</h1>
    <p class="lead">${escapeHtml(name)} is the till for Kenyan shops and restaurants. Take cash and M-Pesa, keep selling when the internet drops, and see at closing what came in and what is missing. It runs on Android, Windows, Linux and in any browser.</p>
    ${from ? `<p class="from">Plans from ${escapeHtml(from)} a month.</p>` : ''}
    <div class="go"><a class="btn" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)}</a>${wa ? `<a href="${escapeHtml(wa)}">Ask us on WhatsApp</a>` : ''}<a href="/plans">See plans and prices</a></div>
    ${days ? `<p class="fine">${days} days free with every part of the app switched on. You pay nothing during the trial.</p>` : ''}
  </div>
  <div class="hero-art">${tillScreen()}${receipt()}</div>
</div></section>
<section class="sect" aria-labelledby="day"><h2 id="day">A day at Mama Ciku's Kitchen</h2>
  <p class="lead measure">One restaurant in Zimmerman, from opening to closing. The screens are examples with made-up sales.</p>
  <ol class="story">${dayStory().map((d) => `<li><p class="when">${escapeHtml(d.when)}</p><p class="what">${escapeHtml(d.text)}</p>${d.screen}</li>`).join('')}</ol>
  <p class="more">Also in the app: stock moved between branches, riders paid for deliveries, credit for regular customers, and profit worked out from the same sales. <a href="/restaurants">See how it works for restaurants</a>.</p>
</section>
<section class="site" aria-labelledby="site">
  <div>
    <h2 id="site">Your shop, open online</h2>
    <p>Every product and price in the till shows on your own website${site?.domain ? ` at yourshop.${escapeHtml(site.domain)}` : ''}. Customers pay by M-Pesa prompt or card, and the order arrives in the app.</p>
    <p>Stock is held for a customer while they pay, so two people can't buy the last one.</p>
    <p>It comes ready for groceries, restaurants, salons, fashion, pharmacies, hardware and more, and you can change the look in the app.</p>
    ${store ? '<p><a href="/plans">See which plans include the shop website</a></p>' : ''}
    ${site?.directory ? '<p><a href="/shops">See shops already online</a></p>' : ''}
  </div>
  ${storePicture(site, name)}
</section>
${subs.length ? `<section class="sect" aria-labelledby="plans"><h2 id="plans">Plans</h2>
  <p class="lead measure">Every plan has the till, stock, customers, payments and staff. Choose by size, and add single parts when you need them.</p>
  ${planGrid(plans, 'monthly', true)}
  <p><a href="/plans">Compare everything each plan includes</a></p>
</section>` : ''}
<section class="sect" aria-labelledby="faq"><h2 id="faq">Questions owners ask</h2>
  <div class="qs">${questions.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('')}</div>
</section>
<section class="invite" aria-labelledby="invite"><h2 id="invite">Close tonight without the calculator.</h2>
  <p>${days ? `Try every feature free for ${days} days.` : 'Choose a plan and start today.'}</p>
  <div class="go"><a class="btn" href="${escapeHtml(trialHref(plans))}">${days && trialHref(plans) !== '/plans' ? 'Start free trial' : trialLabel(plans)}</a>${wa ? `<a class="btn wa" href="${escapeHtml(wa)}">Ask us on WhatsApp</a>` : ''}</div>
</section>`;
  const extraHead = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: questions.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  // Every "<" becomes \u003c so the JSON cannot close its script tag.
  }).replaceAll('<', '\\u003c')}</script>
<style>${HOME_CSS}${PICTURE_CSS}${SCREEN_CSS}${PLAN_CSS}</style>`;
  return platformPage({ title, description, path: '/', siteUrl, site, plans, body, extraHead, onBand: true });
}
