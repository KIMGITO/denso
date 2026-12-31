// denso.co.ke/help: the questions owners ask, a copy of the owner's mock-ups of 2026-12-30 (images 7
// phone, 8 tablet, 9 computer). Each answer is something the app does today; prices, the trial and the
// late-payment days come from get_public_plans. The pill badge above the heading is left out (owner).
// No scripts: the phone's arrows only decorate, every answer is always shown.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { PlatformSite, PublicPlans, brandName, hasTrial, platformPage, subsByPrice, trialHref, trialLabel, whatsappHref } from './platformLayout';
import { art, icon } from './platformArt';
import { spot, SpotName } from './platformSpots';

const money = (n: number) => formatPrice('KSh', n);
/** Amounts in bold, as the mock-up writes the prices ("Starter <b>KSh 865</b>"). */
const boldMoney = (html: string) => html.replace(/KSh [\d,]+\.\d\d/g, (m) => `<b>${m}</b>`);

/** One question, worded for each size as its mock-up has it: computer, tablet, phone. */
interface Question { icon: SpotName; q: [string, string, string]; a: [string, string, string]; extra?: string }

function questions(plans: PublicPlans): Question[] {
  const subs = subsByPrice(plans).filter((p) => p.monthly_price != null);
  const setup = plans.plans.some((p) => Number(p.setup_fee) > 0);
  const list = subs.map((p) => `${p.name} ${money(Number(p.monthly_price))}`).join(', ');
  const cost = list ? `${list} per month.` : 'See the plans page for prices.';
  const grace = typeof plans.grace_days === 'number' ? plans.grace_days : null;
  const kraAuto = plans.modules.some((m) => m.key === 'kra_auto' && m.addable && m.addon_monthly_price != null);
  const pills = subs.length ? `<p class="pills">${subs.map((p) => `<span>${escapeHtml(p.name)} ${escapeHtml(money(Number(p.monthly_price)))}/mo</span>`).join('')}</p>${setup ? '<p class="fine">One-time setup fee applies.</p>' : ''}` : '';
  const devices = `<ul class="devs">${['Phone', 'Tablet', 'Laptop', 'Android', 'Windows', 'Browser']
    .map((l) => `<li>${spot('tick', 12)}${l}</li>`).join('')}</ul>`;
  return [
    { icon: 'price', q: ['How much does it cost?', 'How much does it cost?', 'How much does it cost?'],
      a: [`${cost}${setup ? ' A one-time setup fee applies on your first payment.' : ''}`, `${cost}${setup ? ' One-time setup fee applies.' : ''}`, `${cost}${setup ? ' One-time setup fee applies.' : ''}`], extra: pills },
    { icon: 'devices', q: ['What devices does it work on?', 'What devices?', 'What devices can I use?'],
      a: ['Phone, tablet and laptop. Use what you already have: Android, Windows, Linux or any browser.', 'Phone, tablet, laptop.', 'Phone, tablet, laptop, Android, Windows, browser.'], extra: devices },
    { icon: 'offline', q: ['Does it work offline?', 'Does it work offline?', 'Does it work offline?'],
      a: ['Yes. Cash and M-Pesa sales carry on with no internet and send once you are back online.', 'Yes. Keep selling even when internet is down. Sales send when you are back online.', 'Yes, sell offline, it sends when back online.'] },
    { icon: 'kra', q: ['Does it work with KRA eTIMS?', 'KRA eTIMS?', 'Does it help with KRA eTIMS?'],
      a: [`Yes. Every plan keeps your monthly KRA file of every sale, ready to file.${kraAuto ? ' Sending each sale to eTIMS as it happens is an add-on.' : ''}`, 'Yes. A monthly file of every sale, ready for KRA eTIMS filing.', 'Yes, a monthly KRA eTIMS file.'] },
    { icon: 'privacy', q: ['Is my data private?', 'Data privacy?', 'Is my data private?'],
      a: ['Your data stays yours. Only your business sees it, and each worker sees only what their role allows.', 'Your data stays yours. Only you and your staff can see your business records.', 'Yes, your data stays yours.'] },
    { icon: 'grace', q: ['What happens if I miss a payment?', 'Missed payment?', 'What if I miss a payment?'],
      a: grace != null
        ? [`You get a ${grace} day grace period. Your sales history stays safe while you renew.`, `${grace} day grace. Keep selling while you sort it out.`, `${grace} day grace period.`]
        : ['The app keeps working for a few days. Your sales history stays safe while you renew.', 'A few days of grace. Keep selling while you sort it out.', 'A few days of grace.'] },
  ];
}

/** The line under the phone's closing band. */
const END: { icon: SpotName; label: string; trial?: boolean }[] = [
  { icon: 'tick', label: 'No card required', trial: true }, { icon: 'offline', label: 'Works offline' }, { icon: 'pin', label: 'Made for Kenya' },
];

const PAGE_CSS = `
body{background:#fdf3e6}
.f{position:relative;overflow:hidden;background:linear-gradient(#fdf3e6,#fbf3e7)}
.f .leaf-l{position:absolute;left:0;top:300px;width:90px}.f .leaf-r{position:absolute;right:0;top:40px;width:120px}
.f-in{position:relative;max-width:1117px;margin:0 auto;padding:54px 0 0}
.f-top{display:flex;justify-content:space-between;align-items:flex-start}
.f h1{font-size:58px;line-height:62px;font-weight:700;letter-spacing:-.025em;color:#121f17;margin-top:14px}
.f .sub{margin-top:12px;font-size:19px;line-height:26px;color:#26332b;max-width:500px}
.help{display:flex;gap:16px;width:311px;margin-top:-4px;padding:4px 0 4px 20px;border-left:2px solid #cfe3c6}
.help .hi{flex:0 0 auto}
.help b{display:block;font-size:16.5px;font-weight:600;color:#15241b}.help p{font-size:14px;line-height:20px;color:#3c4840;margin-top:4px}
.help a{display:inline-flex;align-items:center;gap:8px;margin-top:9px;font-size:17px;font-weight:600;color:#1f8f47;text-decoration:none}
.qs{list-style:none;padding:0;margin:31px 0 0;display:grid;grid-template-columns:547px 555px;gap:13px 14px}
.qs>li{display:flex;gap:20px;align-items:flex-start;min-height:107px;padding:18px 4px 16px 0;border-bottom:1px solid #ecdfc9}.qs>li:nth-last-child(-n+2){border-bottom:0}
.qs .qi{flex:0 0 auto;margin-top:2px}
.qs h2{font-size:19.5px;line-height:26px;font-weight:600;color:#15241b}.qs .q1,.qs .q2,.qs .a1,.qs .a2{display:none}
.qs p{font-size:15.5px;line-height:23px;color:#2e3a33;margin-top:6px}.qs p b{font-weight:600;color:#15241b}.qs .chev,.qs .pills,.qs .fine,.qs .devs,.f .bubble,.m-end{display:none}
.band{position:relative;overflow:hidden;margin:26px -8px 0;padding:30px 52px 30px 53px;border-radius:28px 28px 0 0;background:radial-gradient(400px 300px at 95% 30%,#1a6d3f,transparent 70%),linear-gradient(110deg,#0a5a33,#0b4f2d);color:#fff;display:grid;grid-template-columns:1fr auto;align-items:center;column-gap:40px}
.band h2{font-size:37px;line-height:41px;font-weight:600;letter-spacing:-.015em;max-width:380px}.band>div>p{font-size:17px;line-height:23px;color:#e0ece3;margin-top:16px;max-width:360px}
.band .acts2{display:flex;align-items:center;gap:36px;margin-right:16px}
.band .try{white-space:nowrap;display:inline-flex;align-items:center;gap:22px;height:56px;padding:0 30px;border-radius:999px;background:linear-gradient(#2db354,#1d9c46);color:#fff;text-decoration:none;font-size:21px;font-weight:500;box-shadow:0 8px 18px -10px rgba(0,0,0,.6)}
.band .see{display:inline-flex;align-items:center;gap:12px;color:#fff;text-decoration:none;font-size:19px;font-weight:500}
.band .bc{display:flex;gap:0;list-style:none;padding:0;margin:22px 0 0;font-size:15px;color:#e8f1ea}.band .bc li{display:flex;align-items:center;gap:9px;padding:0 17px}.band .bc li:first-child{padding-left:6px}.band .bc li+li{border-left:1px solid rgba(255,255,255,.3)}
.band .bi{display:none}
@media (max-width:1199px){
  .f .leaf-l,.f .leaf-r,.help{display:none}.f .bubble{display:block;width:100px;margin:-10px 20px 0 0}
  .f .sub .rest{display:none}.f-in{padding:46px 0 0 33px;max-width:none}.f h1{font-size:46px;line-height:52px;margin-top:0}.f .sub{font-size:18px;max-width:none;margin-top:6px}
  .qs{grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:35px;row-gap:0;margin:16px 0 0}
  .qs>li{min-height:105px;padding:10px 0 12px;gap:18px}.qs .qi{width:54px;height:54px}
  .qs h2{font-size:21px}.qs p{font-size:16.5px;line-height:23px;margin-top:5px}.qs .q0,.qs .a0{display:none}.qs .q1,.qs .a1{display:block}
  .band{margin:8px 20px 0 -13px;padding:30px 30px 30px 32px;border-radius:24px 24px 0 0}
  .band h2{font-size:30px;line-height:38px;max-width:none}.band>div>p{font-size:17px;margin-top:6px;max-width:400px}
  .band .acts2{flex-direction:column;gap:12px;margin:0}.band .try{height:50px;font-size:19px;padding:0 24px;gap:14px}.band .see{font-size:18px}.band .bc{display:none}
  .band{grid-template-columns:1fr auto auto}.band .bi{display:block}}
@media (min-width:700px) and (max-width:1039px){.qs{grid-template-columns:minmax(0,1fr)}.qs>li:nth-last-child(-n+2){border-bottom:1px solid #ecdfc9}.qs>li:last-child{border-bottom:0}
  .band{grid-template-columns:minmax(0,1fr);margin-right:0}.band .bi{display:none}.band .acts2{flex-direction:row;flex-wrap:wrap;gap:12px 28px}.f-in{padding-right:33px}}
@media (max-width:699px){
  .f{background:#fcf5ea}.f .bubble{display:none}
  .f .sub .rest{display:inline}.f-in{padding:24px 15px 0}.f h1{font-size:40px;line-height:44px;color:#0d4a2a;margin-left:9px}.f .sub{font-size:14px;line-height:19px;color:#3d5546;margin:10px 0 0 9px;max-width:290px}
  .qs{display:block;margin:20px 0 0}
  .qs>li{position:relative;display:block;min-height:0;padding:12px 40px 12px 2px;border-bottom:1px solid #ecdfc9!important}.qs>li:last-child{border-bottom:0!important}
  .qs .qi{display:none}.qs h2{font-size:12.5px;line-height:17px}.qs p{font-size:10px;line-height:15px;margin-top:3px;color:#3a463e}
  .qs .q1,.qs .a1{display:none}.qs .q2,.qs .a2{display:block}
  .qs .chev{display:flex;position:absolute;right:4px;top:13px;color:#2a9a48}
  .qs p b{font-weight:400;color:inherit}.qs .pills{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}.qs .pills span{white-space:nowrap;font-size:9px;color:#1f6f3b;font-weight:600}.qs .pills span+span{border-left:1px solid #d9ceb8;padding-left:6px}.qs .fine{display:block;font-size:8.5px;margin-top:5px}
  .qs .devs{display:flex;justify-content:space-between;list-style:none;padding:0;margin:8px 0 0;font-size:8.5px;color:#2e3a33}.qs .devs>li{display:flex;align-items:center;gap:3px}
  .band{display:block;margin:10px 0 0;padding:16px 18px 10px;border-radius:12px}.band .bi{display:none}
  .band h2{font-size:21px;line-height:24px;white-space:normal;max-width:220px}.band>div>p{font-size:11px;line-height:15px;max-width:none}
  .band .acts2{margin-top:10px;gap:6px;align-items:stretch}.band .try{justify-content:center;height:34px;font-size:13px;border-radius:10px;gap:12px}.band .see{justify-content:center;font-size:12px}
  .m-end{display:flex;justify-content:center;list-style:none;padding:0;margin:0;padding:12px 0 16px;font-size:9.5px;color:#2e3a33}.m-end li{display:flex;align-items:center;gap:5px;padding:0 10px}.m-end li+li{border-left:1px solid #e1d8c6}}`;

export function helpPageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const qs = questions(plans);
  const wa = whatsappHref(site, `Hello, I have a question about ${name}.`);
  const trial = hasTrial(plans);
  const checks = [...(trial ? ['No card needed'] : []), 'Works offline', 'Set up in minutes'];
  const plain = (q: Question) => `${q.a[0]}`;
  const body = `
<section class="f" aria-labelledby="top">
  ${art('leaf-faq-l', '', 'leaf-l')}${art('leaf-faq-r', '', 'leaf-r')}
  <div class="f-in">
    <div class="f-top"><div><h1 id="top">Questions? Answered.</h1>
      <p class="sub">Everything Kenyan shop owners ask us before getting started<span class="rest">. Clear answers, no surprises</span>.</p></div>
      <aside class="help">${spot('chat', 56, 'hi')}<div><b>Still have questions?</b><p>Send us a message and a person answers.</p>
        ${wa ? `<a href="${escapeHtml(wa)}">Chat on WhatsApp ${icon('arrow', 'sm')}</a>` : `<a href="/contact">Contact us ${icon('arrow', 'sm')}</a>`}</div></aside>
      ${spot('chat', 100, 'bubble')}</div>
    <ul class="qs">${qs.map((q, i) => `<li>${spot(q.icon, 60, 'qi')}<div>${q.q.map((t, k) => `<h2 class="q${k}">${escapeHtml(t)}</h2>`).join('')}${q.a.map((t, k) => `<p class="a${k}">${boldMoney(escapeHtml(t))}</p>`).join('')}${q.extra ?? ''}</div><span class="chev">${icon(i === 0 ? 'chevronUp' : 'chevron', 'xs')}</span></li>`).join('')}</ul>
    <section class="band" aria-labelledby="close"><div><h2 id="close">Close today knowing your numbers.</h2><p>Track cash, M-Pesa and stock in one place, and close every day with confidence.</p></div>
      <div><div class="acts2"><a class="try" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)} ${icon('arrow', 'lg')}</a><a class="see" href="/plans">See Plans ${icon('chevron', 'sm')}</a></div>
        <ul class="bc">${checks.map((c) => `<li>${spot('tickLight', 16)}${escapeHtml(c)}</li>`).join('')}</ul></div>
      ${spot('receipt', 76, 'bi')}</section>
  </div>
  <ul class="m-end">${END.filter((e) => trial || !e.trial).map((e) => `<li>${spot(e.icon, 16)}${e.label}</li>`).join('')}</ul>
</section>`;
  const ld = `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: qs.map((q) => ({ '@type': 'Question', name: q.q[0], acceptedAnswer: { '@type': 'Answer', text: plain(q) } })) }).replaceAll('<', '\\u003c')}</script>`;
  return platformPage({ title: `Questions about ${name}: prices, offline, KRA eTIMS`, description: `Prices, devices, working offline, KRA eTIMS, privacy and late payments: what Kenyan shop owners ask about ${name}.`,
    path: '/help', siteUrl, site, plans, body, extraHead: `${ld}<style>${PAGE_CSS}</style>` });
}
