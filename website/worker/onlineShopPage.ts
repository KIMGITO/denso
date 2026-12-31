// denso.co.ke/online-shop: the shop website, a copy of the owner's mock-ups of 2026-12-30 (images 13
// phone, 15 tablet, 16 computer). The pictures are the mock-ups' own, cut by cut-platform-art.py with
// the mock-ups' logo painted out; the little info cards on them are page text, so they stay sharp. Each
// line is something the app does today: the shop website shows the till's products and prices,
// customers pay by M-Pesa prompt or card, the order arrives in the app, stock is held while they pay.
// The pill badge ("For online shop") is left out (owner). No scripts.
import { escapeHtml } from '../src/render';
import { PlatformSite, PublicPlans, WHITE_HEADER, brandName, hasTrial, platformPage, trialHref, trialLabel } from './platformLayout';
import { art, icon } from './platformArt';
import { spot, SpotName } from './platformSpots';

/** A feature in the words of each mock-up: computer, tablet, phone. */
const FEATURES = [
  { eyebrow: 'Payments', title: ['One till for Cash M-Pesa Card', 'One till for Cash M-Pesa Card', 'One till for Cash, M-Pesa and Card.'],
    text: ['Take every payment at one till, in store and online.', 'Cash, M-Pesa and Card in one till.'], icon: 'cash' as SpotName },
  { eyebrow: 'Matching', title: ['M-Pesa code matching', 'M-Pesa code matching', 'M-Pesa code matching.'],
    text: ['Each online payment is checked before the order is confirmed.', 'Every M-Pesa sale carries its code.'], icon: 'match' as SpotName },
  { eyebrow: 'Stock', title: ['Stock that warns you', 'Stock that warns you', 'Stock that warns you.'],
    text: ['Low stock alerts, and stock held while a customer pays.', 'Low stock alerts before you run out.'], icon: 'alert' as SpotName },
  { eyebrow: 'Offline', title: ['Sell offline', 'Sell offline', 'Sell offline.'],
    text: ['Keep selling in store even when internet is down.', 'The till keeps selling without internet.'], icon: 'offline' as SpotName },
] as const;

const STEPS = [
  { pic: ['os-step1', 'os-tab-step1'], title: ['Customer orders online', 'Customer orders', 'Customer orders online'], text: ['From your website, anytime.', 'From your website, any time.', 'From your website, anytime.'] },
  { pic: ['os-step2', 'os-tab-step2'], title: ['Pays by M-Pesa prompt or card', 'Pays by M-Pesa or card', 'Pays by M-Pesa prompt or card'], text: ['Secure payment, every time.', 'Secure checkout, instant confirmation.', 'Simple checkout, no calls needed.'] },
  { pic: ['os-step3', 'os-tab-step3'], title: ['Order lands in your till', 'Order lands in till', 'Order lands in your till'], text: ['Pick, pack and deliver with ease.', 'Ready to pack, print and deliver.', 'Ready to pack and send.'] },
] as const;

/** Words for each size, shown by the size's class. */
const sized = (words: readonly string[], tag = 'span') => words.map((w, i) => `<${tag} class="z${i}">${escapeHtml(w)}</${tag}>`).join('');

const PAGE_CSS = `
body{background:#fbf8f0}
.z1,.z2,.os .pt,.os .pm,.steps .a-t{display:none}
.os{position:relative;overflow:hidden;background:linear-gradient(#fbf8ef,#faf7ee);padding-bottom:40px}
.os-in{position:relative;width:1300px;margin:0 auto}
.os h1{padding-top:33px;text-align:center;font-size:67px;line-height:77px;font-weight:700;letter-spacing:-.025em;color:#0d3a22}
.os .sub{text-align:center;margin:18px auto 0;font-size:23px;line-height:29px;color:#2a3a30;max-width:600px}
.os .pd{position:relative;height:360px;margin-top:-75px}
.os .pd .art{position:absolute;bottom:0}.os .pd .a1{left:9px;width:351px}.os .pd .a2{left:427px;width:438px}.os .pd .a3{left:913px;width:407px}
.card{position:absolute;background:#fff;border-radius:9px;box-shadow:0 4px 14px -6px rgba(30,40,20,.3);font-size:13px;line-height:17px;color:#1d2a22}
.card .ic{color:#1f8f47}.card i{font-style:normal;color:#2a9a48}
.c1{left:18px;top:43px;width:78px;padding:10px 8px 8px 12px}.c1 .sp{margin-bottom:10px}
.c2{left:303px;top:133px;width:101px;padding:10px 12px;font-size:12px}.c2 b{display:block;font-size:17px;color:#1f8f47}
.c3{left:680px;top:98px;width:168px;padding:13px 14px;display:flex;gap:10px}.c3 b{font-size:15px;font-weight:500}.c3 small{white-space:nowrap;display:block;font-size:11px;color:#3c4840}
.c4{left:895px;top:83px;width:102px;padding:12px 12px 10px}.c4 .sp{margin-bottom:6px}
.feats{list-style:none;margin:15px 0 0;padding:0 0 10px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-top:1px solid #e6ddcb;border-bottom:1px solid #e6ddcb}
.feats li{display:flex;flex-direction:column;align-items:center;text-align:center;padding:0 10px}.feats .sp{width:76px;height:76px;margin-top:12px}
.feats .eb{margin-top:5px;font-size:14px;letter-spacing:.14em;font-variant:small-caps;text-transform:lowercase;color:#2f8f47}.feats .eb::first-letter{text-transform:uppercase}
.feats h2{font-size:20px;line-height:26px;font-weight:600;color:#15241b}.feats p{font-size:15px;line-height:20px;color:#2e3a33;max-width:250px;margin-top:4px}
.steps{list-style:none;padding:0;margin:14px 0 0 45px;display:flex;justify-content:center;gap:105px}
.steps li{position:relative;display:grid;grid-template-columns:34px auto;grid-template-rows:58px auto auto;column-gap:18px;white-space:nowrap}
.steps .art{grid-column:2;grid-row:1;height:58px;width:auto;justify-self:start;margin-left:55px;object-fit:contain}
.steps .n{grid-column:1;grid-row:2/4;align-self:center;width:34px;height:34px;border-radius:50%;background:#1d8a45;color:#fff;font-size:20px;font-weight:600;display:flex;align-items:center;justify-content:center}
.steps h2{grid-column:2;font-size:19px;line-height:24px;font-weight:600;color:#15241b;margin-top:8px}.steps p{grid-column:2;font-size:15px;color:#2e3a33}
.steps li+li::before{content:"";position:absolute;left:-95px;top:46px;width:62px;border-top:2px dashed #2a9a48}
.steps li+li::after{content:"";position:absolute;left:-37px;top:41px;width:8px;height:8px;border-top:2px solid #2a9a48;border-right:2px solid #2a9a48;transform:rotate(45deg)}
.go2{display:flex;justify-content:center;align-items:center;gap:38px;margin-top:18px}
.go2 .try{display:inline-flex;align-items:center;gap:30px;height:62px;padding:0 36px;border-radius:999px;background:#0e6b3a;color:#fff;font-size:24px;font-weight:500;text-decoration:none}
.go2 .see{display:inline-flex;align-items:center;gap:16px;font-size:22px;font-weight:600;color:#0e5a32;text-decoration:none}
.end{display:flex;justify-content:center;list-style:none;padding:0;margin:14px 0 0;font-size:15px;color:#5b675f}.end li{padding:0 18px}.end li+li{border-left:1px solid #d8d2c4}
@media (max-width:1299px){.os-in{transform:scale(calc(100vw / 1320px));transform-origin:top center}}@media (min-width:1200px) and (max-width:1299px){.os-in{margin-left:calc((100% - 1300px) / 2)}}
@media (max-width:1199px){
  .top.white{background:transparent;box-shadow:none}.top.white .top-in{height:70px;padding-left:572px}.top.white .brand img{width:34px;height:34px}.top.white .brand b{font-size:23px}.top.white .brand b span{font-size:10px}
  .os-in{transform:none;width:auto;display:grid;grid-template-columns:545px minmax(0,1fr);column-gap:22px;padding:0 24px 0 5px}
  .os .pd{display:none}.os .pt{display:block;grid-column:1;grid-row:1/5;width:545px;margin-top:6px}
  .os h1{grid-column:2;text-align:left;padding-top:58px;font-size:39px;line-height:45px;color:#0f3d24}
  .os .sub .z0{display:none}.os .sub .z1{display:inline}.os .sub{grid-column:2;text-align:left;margin:22px 0 0;font-size:19px;line-height:25px;max-width:none}
  .feats{grid-column:2;display:block;background:none;margin:18px 0 0;padding:0}
  .feats li{flex-direction:row;align-items:center;text-align:left;gap:16px;height:88px}.feats .sp{width:58px;height:58px;margin:0;flex:0 0 auto}
  .feats .eb,.feats .z0,.feats .z2{display:none}.feats .z1{display:block}
  .feats h2{font-size:20.5px;line-height:26px}.feats p{max-width:none;font-size:15px;margin-top:2px}
  .steps{grid-column:1;grid-row:5;margin:4px 0 0 15px;width:540px;padding:10px 0 12px;justify-content:space-around}
  .steps{gap:0;margin-left:15px}.steps li::after{display:none}.steps li{white-space:normal;width:auto;display:flex;flex-direction:column;align-items:center;text-align:center}
  .steps .n,.steps li:first-child .n{position:absolute;left:-12px;top:4px;margin:0;width:30px;height:30px;font-size:17px}
  .steps .art,.steps li:first-child .art{height:56px;margin:0}.steps .a-d{display:none}.steps .a-t{display:block}
  .steps h2,.steps p,.steps li:first-child h2,.steps li:first-child p{margin:0}.steps h2{font-size:14.5px;margin-top:6px}.steps p{font-size:12px;line-height:16px;max-width:140px}
  .steps .z0,.steps .z2{display:none}.steps .z1{display:block}.steps li+li::before{content:"→";border:0;left:-46px;top:30px;font-size:28px;color:#3a463e;width:auto}
  .go2{grid-column:2;grid-row:5;justify-content:space-between;margin-top:20px;gap:20px}.go2 .try{height:50px;font-size:18.5px;padding:0 24px;gap:22px;white-space:nowrap}.go2 .see{font-size:19px;white-space:nowrap}
  .end{display:none}}
@media (min-width:700px) and (max-width:1039px){
  .top.white .top-in{padding-left:33px}
  .os-in{grid-template-columns:minmax(0,1fr);padding:0 33px}.os-in>*{grid-column:1!important;grid-row:auto!important}
  .os .pt{width:100%;max-width:545px}.steps{width:auto;margin-left:0}.go2{justify-content:flex-start;flex-wrap:wrap}}
@media (max-width:699px){
  .top.white{background:#fbf8f0}.top.white .top-in{height:46px;padding-left:20px}.top.white .brand img{width:32px;height:32px}.top.white .brand b{font-size:24px}
  .os{padding-bottom:20px}.os-in{display:block;padding:0 20px}
  .os .pt{display:none}.os .pm{display:block;width:100%;margin:4px 0 -4px}
  .os h1{text-align:center;padding-top:8px;font-size:31px;line-height:30px;color:#0f4a2a}
  .os .sub .z1{display:none}.os .sub .z2{display:inline}.os .sub{text-align:center;margin:8px auto 0;font-size:12px;line-height:14px;max-width:340px}
  .feats{padding:4px 0;margin:0 10px}
  .feats li{height:25px;gap:14px}.feats .sp{width:20px;height:20px}
  .feats .z1{display:none!important}.feats .z2{display:block}.feats h2{font-size:12.5px;line-height:16px;font-weight:600}.feats p{display:none}
  .steps{display:block;width:auto;margin:6px 10px 0!important;padding:6px 0 6px;border-top:1px solid #e6ddcb}
  .steps::before{content:"Online Shop steps";display:block;font-size:13px;font-weight:600;color:#15241b;margin-bottom:4px}
  .steps li{display:grid;grid-template-columns:20px 1fr;grid-template-rows:auto auto;column-gap:12px;text-align:left;align-items:center;padding:2px 0}
  .steps .art{display:none!important}.steps .n,.steps li:first-child .n{position:static;grid-row:1/3;background:none;color:#15241b;font-size:12px;width:auto;height:auto}
  .steps h2{grid-column:2;font-size:11px;line-height:13px;margin:0}.steps p{grid-column:2;font-size:9px;line-height:11px;max-width:none}
  .steps .z1{display:none!important}.steps .z2{display:block}.steps li+li::before{display:none}
  .go2{flex-direction:column;gap:6px;margin:8px 22px 0}.go2 .try{width:100%;justify-content:center;height:31px;font-size:16px;border-radius:14px;gap:0;padding:0}.go2 .try .ic{display:none}.go2 .see{font-size:13px;font-weight:500;gap:8px}}`;

export function onlineShopPageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const trial = hasTrial(plans);
  const end = [...(trial ? ['No card needed'] : []), 'Set up in minutes', 'Works offline'];
  const body = `
<section class="os" aria-labelledby="top"><div class="os-in">
  <h1 id="top">Your shop,<br class="b2"> open online.<br> Even after you close.</h1>
  <p class="sub"><span class="z0">Every business gets its own website. Your prices from the till show online, customers pay by M-Pesa or card.</span><span class="z1">Every business gets its own website.<br>Your prices from the till show online.</span><span class="z2">Every business gets its own website. Your prices from the till show online, customers pay by M-Pesa or card.</span></p>
  <div class="pd">${art('shop-phone', 'A phone showing a shop website with vegetables and prices', 'a1', true)}${art('scene-rider', 'A rider on a motorbike taking an order to a customer', 'a2')}${art('scene-stall', 'A shopkeeper at a counter with fresh produce and a till', 'a3')}
    <p class="card c1">${spot('website', 34)}Your own<br>website&nbsp;<i>✓</i></p>
    <p class="card c2"><b>M-Pesa</b>Pay online <i>✓</i></p>
    <p class="card c3">${spot('pin', 28)}<span><b>Delivered</b><small>to customer's door&nbsp;<i>✓</i></small></span></p>
    <p class="card c4">${spot('sameprice', 40)}Same prices<br>as in store&nbsp;<i>✓</i></p></div>
  ${art('os-tab-scene', 'A phone with a shop website, a shop stall, a basket of groceries and a rider on a scooter', 'pt')}
  ${art('os-m-scene', 'A phone showing a shop website, with M-Pesa payment received and a new order', 'pm')}
  <ul class="feats">${FEATURES.map((f) => `<li>${spot(f.icon, 76)}<div><p class="eb">${f.eyebrow}</p>${sized(f.title, 'h2')}${sized(f.text, 'p')}</div></li>`).join('')}</ul>
  <ol class="steps">${STEPS.map((st, i) => `<li>${art(st.pic[0], '', 'a-d')}${art(st.pic[1], '', 'a-t')}<span class="n">${i + 1}</span>${sized(st.title, 'h2')}${sized(st.text, 'p')}</li>`).join('')}</ol>
  <div class="go2"><a class="try" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)} ${icon('arrow', 'lg')}</a><a class="see" href="/plans">See Plans ${icon('chevronRight', 'md')}</a></div>
  <ul class="end">${end.map((e) => `<li>${e}</li>`).join('')}</ul>
</div></section>`;
  return platformPage({
    title: `Online Shop for Kenyan Businesses, M-Pesa and Card - ${name}`,
    description: `Your own shop website with the till's products and prices. Customers pay by M-Pesa prompt or card and the order arrives in ${name}.`,
    path: '/online-shop', siteUrl, site, plans, body, header: WHITE_HEADER,
    extraHead: `<style>${PAGE_CSS}.b2{display:none}@media (max-width:699px){.b2{display:inline}}</style>`,
  });
}
