// Customer emails from the outbox (migration 20261218003): one subject and body per kind.
// Every value is escaped (esc); amounts come from the order row and use the money rule
// (2 decimal places, same as website/src/numbers.ts formatPrice).
import { button, esc, layout, p } from "./emailLayout.ts";

export type EmailKind =
  | "order_placed" | "payment_received" | "payment_failed" | "order_preparing" | "out_for_delivery"
  | "ready_for_pickup" | "order_completed" | "order_cancelled" | "review_request" | "welcome" | "promotion";

export type EmailPurpose = "service" | "promotion" | "account";

export interface EmailShop {
  name?: string;
  color?: string;
  email?: string;
  phone?: string;
  address?: string;
  host?: string;
  slug?: string;
}

export interface EmailItem {
  name?: string;
  unit?: string;
  quantity?: number | string;
  unitPrice?: number | string;
  lineTotal?: number | string;
}

/** What fn_email_order_payload, fn_email_welcome and staff_queue_campaign_email put in payload. */
export interface EmailPayload {
  shop?: EmailShop;
  orderNumber?: number | string;
  status?: string;
  fulfilment?: string;
  address?: string;
  zone?: string;
  items?: EmailItem[];
  subtotal?: number | string;
  deliveryFee?: number | string;
  discount?: number | string;
  pointsUsed?: number;
  promoCode?: string;
  total?: number | string;
  paymentMethod?: string;
  paymentReference?: string;
  receiptNumber?: string;
  rider?: string;
  cancelReason?: string;
  holdEndsAt?: string;
  createdAt?: string;
  headline?: string;
  body?: string;
  discountLabel?: string;
  ctaLabel?: string;
  landing?: string;
  link?: string;
  image?: string;
  imageAlt?: string;
  endsAt?: string;
}

export interface OutboxRow {
  id: string;
  business_id: string;
  kind: EmailKind;
  purpose: EmailPurpose;
  to_email: string | null;
  to_name: string | null;
  customer_id: string | null;
  payload: EmailPayload;
}

export interface EmailLinks {
  /** The shop's website, e.g. "https://kaykays.denso.app". */
  site: string;
  /** One-click unsubscribe page, for adverts. */
  unsubscribe?: string;
}

export interface BuiltEmail {
  subject: string;
  html: string;
}

const DEFAULT_COLOR = "#f59e0b";
const MONEY_PLACES = 2;
const QTY_PLACES = 1;
const PREHEADER_MAX = 90;
const NAIROBI = "Africa/Nairobi";

/** "KSh 1,250.50". */
export function money(value: unknown): string {
  const n = Number(value) || 0;
  return `KSh ${n.toLocaleString("en-KE", { minimumFractionDigits: MONEY_PLACES, maximumFractionDigits: MONEY_PLACES })}`;
}

/** "2", "1.5". */
function qty(value: unknown): string {
  return (Number(value) || 0).toLocaleString("en-KE", { maximumFractionDigits: QTY_PLACES });
}

/** "14:35" in Kenya time. */
function clock(iso: unknown): string {
  const d = new Date(String(iso || ""));
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-KE", { timeZone: NAIROBI, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

/** "31 Dec 2026". */
function day(iso: unknown): string {
  const d = new Date(String(iso || ""));
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-KE", { timeZone: NAIROBI, day: "numeric", month: "short", year: "numeric" }).format(d);
}

const CELL = "padding:8px 0;border-bottom:1px solid #e2e8f0;vertical-align:top;";
const NUM = `${CELL}text-align:right;white-space:nowrap;`;
const MUTED = "color:#475569;";
const STRONG = "font-weight:700;color:#0f172a;";

function totalLine(label: string, value: string, strong = false): string {
  const style = strong ? STRONG : MUTED;
  return `<tr><td style="padding:4px 0;${style}">${esc(label)}</td>
    <td style="padding:4px 0;text-align:right;white-space:nowrap;${style}">${esc(value)}</td></tr>`;
}

/** The items and totals, as in a receipt. */
function itemsTable(o: EmailPayload): string {
  const rows = (o.items ?? []).map((i) => `<tr>
    <td style="${CELL}">${esc(i.name)}<br><span style="color:#64748b;font-size:13px;">${esc(qty(i.quantity))}${i.unit ? " " + esc(i.unit) : ""} x ${esc(money(i.unitPrice))}</span></td>
    <td style="${NUM}">${esc(money(i.lineTotal))}</td></tr>`).join("");
  const fee = Number(o.deliveryFee) || 0;
  const discount = Number(o.discount) || 0;
  const discountLabel = o.promoCode ? `Discount (${o.promoCode})` : "Discount and points";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;font-size:14px;">
    ${rows}
    ${totalLine("Items", money(o.subtotal))}
    ${fee > 0 ? totalLine("Delivery", money(fee)) : ""}
    ${discount > 0 ? totalLine(discountLabel, "- " + money(discount)) : ""}
    ${totalLine("Total", money(o.total), true)}
  </table>`;
}

function detailBox(rows: [string, string][]): string {
  const body = rows.filter(([, v]) => v).map(([k, v]) =>
    `<tr><td style="padding:3px 12px 3px 0;color:#64748b;white-space:nowrap;vertical-align:top;">${esc(k)}</td><td style="padding:3px 0;color:#0f172a;">${esc(v)}</td></tr>`).join("");
  if (!body) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 16px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:14px;width:100%;">${body}</table>`;
}

const WHY: Record<EmailPurpose, (shop: string) => string> = {
  promotion: (shop) => `You're getting this because you agreed to offers from ${shop}.`,
  account: (shop) => `You're getting this because you made an account at ${shop}.`,
  service: (shop) => `You're getting this because you ordered from ${shop}.`,
};

const CANCEL_REASON: Record<string, string> = {
  hold_expired: "We held your items for 30 minutes, but the payment didn't arrive, so the order was cancelled and the items went back on sale.",
  customer: "You cancelled this order.",
};
const CANCEL_OTHER = "The shop cancelled this order. If you have questions, please contact us.";

function shopFooter(shop: EmailShop, why: string, unsubscribe?: string): string {
  const contact = [shop.phone, shop.email, shop.address].filter(Boolean).map((x) => esc(x)).join(" &middot; ");
  return [
    `<strong style="color:#64748b;">${esc(shop.name || "")}</strong>${contact ? `<br>${contact}` : ""}`,
    esc(why),
    unsubscribe ? `<a href="${esc(unsubscribe)}" style="color:#64748b;">Unsubscribe from offers</a>` : "",
  ].filter(Boolean).join("<br>");
}

/** What every template gets. */
interface Ctx {
  o: EmailPayload;
  shop: EmailShop;
  shopName: string;
  color: string;
  hello: string;
  /** "#1042" */
  n: string;
  pickup: boolean;
  links: EmailLinks;
  orders: string;
}

/** subject, heading, body html, optional inbox preview text */
type Parts = [string, string, string, string?];

const deliverTo = (o: EmailPayload) => [o.address, o.zone].filter(Boolean).join(", ");

const TEMPLATES: Record<EmailKind, (c: Ctx) => Parts> = {
  order_placed: ({ o, n, hello, pickup, shopName, orders, color }) => {
    const unpaid = o.status === "pending_payment" || o.status === "payment_failed";
    return [`We got your order ${n}`, "Thanks for your order",
      hello + p(`We've received order <strong>${esc(n)}</strong>.`) +
        (unpaid && o.holdEndsAt
          ? p(`We're holding your items until <strong>${esc(clock(o.holdEndsAt))}</strong>. Please finish paying by then to keep them.`)
          : "") +
        itemsTable(o) +
        detailBox([[pickup ? "Pickup" : "Delivery to", pickup ? shopName : deliverTo(o)]]) +
        button(orders, unpaid ? "Pay for your order" : "View your order", color),
      `Order ${n}: ${money(o.total)}`];
  },
  payment_received: ({ o, n, hello, pickup, orders, color }) => [`Payment received for order ${n}`, "Payment received",
    hello + p(`Thank you. We've received <strong>${esc(money(o.total))}</strong> for order <strong>${esc(n)}</strong>. This email is your receipt.`) +
      detailBox([
        ["Receipt", String(o.receiptNumber || "")],
        ["Paid by", String(o.paymentMethod || "")],
        ["Reference", String(o.paymentReference || "")],
        ["Date", day(o.createdAt)],
      ]) +
      itemsTable(o) +
      p(pickup ? "We'll email you when it's ready to collect." : "We'll email you when it's on its way.") +
      button(orders, "Track your order", color)],
  payment_failed: ({ o, n, hello, orders, color }) => [`Payment for order ${n} didn't go through`, "Your payment didn't go through",
    hello + p(`We couldn't take the payment for order <strong>${esc(n)}</strong>. No money was taken.`) +
      (o.holdEndsAt ? p(`Your items are held until <strong>${esc(clock(o.holdEndsAt))}</strong>. You can try again before then.`) : "") +
      button(orders, "Try again", color)],
  order_preparing: ({ n, hello, pickup, orders, color }) => [`We're preparing order ${n}`, "We're preparing your order",
    hello + p(`Good news: we've started preparing order <strong>${esc(n)}</strong>.`) +
      p(pickup ? "We'll email you as soon as it's ready to collect." : "We'll email you when a rider is on the way.") +
      button(orders, "Track your order", color)],
  out_for_delivery: ({ o, n, hello, shop, orders, color }) => [`Order ${n} is on its way`, "Your order is on its way",
    hello + p(`Order <strong>${esc(n)}</strong> has left the shop.`) +
      detailBox([["Rider", String(o.rider || "")], ["Delivering to", deliverTo(o)]]) +
      (shop.phone ? p(`Questions? Call us on ${esc(shop.phone)}.`) : "") +
      button(orders, "Track your order", color)],
  ready_for_pickup: ({ n, hello, shop, shopName }) => [`Order ${n} is ready for pickup`, "Your order is ready",
    hello + p(`Order <strong>${esc(n)}</strong> is packed and ready to collect.`) +
      detailBox([["Collect from", [shopName, shop.address].filter(Boolean).join(", ")], ["Phone", String(shop.phone || "")]]) +
      p("Please bring your order number.")],
  order_completed: ({ n, hello, pickup, links, color }) => [`Order ${n} is complete`, "Thank you for shopping with us",
    hello + p(`Order <strong>${esc(n)}</strong> is ${pickup ? "collected" : "delivered"}. We hope you enjoy it.`) +
      button(`${links.site}/shop`, "Shop again", color)],
  order_cancelled: ({ o, n, hello, links, color }) => [`Order ${n} was cancelled`, "Your order was cancelled",
    hello + p(`Order <strong>${esc(n)}</strong> was cancelled. ${esc(CANCEL_REASON[o.cancelReason ?? ""] ?? CANCEL_OTHER)}`) +
      (Number(o.pointsUsed) > 0 ? p("Any points you used are back in your account.") : "") +
      p("No money was taken for it.") +
      button(`${links.site}/cart`, "Order again", color)],
  review_request: ({ n, hello, shopName, links, color }) => [`How was order ${n}?`, `How was your order from ${shopName}?`,
    hello + p(`Thank you for order <strong>${esc(n)}</strong>. Would you take a minute to rate us? Your review helps other shoppers and helps us do better.`) +
      button(`${links.site}/reviews`, "Rate us", color) +
      p(`<span style="font-size:13px;color:#64748b;">Something wrong with the order? Just reply to this email.</span>`)],
  welcome: ({ hello, shopName, links, color }) => [`Welcome to ${shopName}`, `Welcome to ${shopName}`,
    hello + p("Your account is ready. You can now order online, track your orders and collect points on every purchase.") +
      button(`${links.site}/shop`, "Start shopping", color)],
  promotion: ({ o, hello, shopName, links, color }) => {
    const landing = o.landing ? `${links.site}/promo/${encodeURIComponent(o.landing)}` : `${links.site}/shop`;
    const target = o.link || landing;
    const headline = String(o.headline || shopName);
    const image = typeof o.image === "string" && o.image.startsWith("https://")
      ? `<a href="${esc(target)}"><img src="${esc(o.image)}" alt="${esc(o.imageAlt || headline)}" width="504" style="display:block;width:100%;max-width:504px;height:auto;border-radius:10px;margin:0 0 16px;"></a>`
      : "";
    return [o.discountLabel ? `${headline}: ${o.discountLabel}` : headline, headline,
      image + hello +
        (o.body ? p(esc(o.body)) : "") +
        (o.discountLabel ? p(`<strong style="color:#0f172a;">${esc(o.discountLabel)}</strong>`) : "") +
        (o.endsAt ? p(`<span style="font-size:13px;color:#64748b;">Until ${esc(day(o.endsAt))}.</span>`) : "") +
        button(target, String(o.ctaLabel || "Shop now"), color)];
  },
};

export function buildCustomerEmail(row: OutboxRow, links: EmailLinks): BuiltEmail {
  const o = row.payload || {};
  const shop = o.shop || {};
  const shopName = String(shop.name || "Our shop");
  // A hex colour: matches "#f59e0b" and "#fff", rejects "red" and "url(x)".
  // https://regex101.com/?regex=%5E%23%5B0-9a-f%5D%7B3%2C8%7D%24&flags=i&testString=%23f59e0b
  const color = /^#[0-9a-f]{3,8}$/i.test(String(shop.color || "")) ? String(shop.color) : DEFAULT_COLOR;
  const first = String(row.to_name || "").trim().split(" ")[0] || "";
  const ctx: Ctx = {
    o, shop, shopName, color, links,
    hello: p(first ? `Hello ${esc(first)},` : "Hello,"),
    n: o.orderNumber ? `#${o.orderNumber}` : "",
    pickup: o.fulfilment === "pickup",
    orders: `${links.site}/account/orders`,
  };
  const [subject, heading, body, preheader] = TEMPLATES[row.kind](ctx);
  return {
    subject,
    html: layout({
      appName: shopName, color, heading, body,
      preheader: (preheader || subject).slice(0, PREHEADER_MAX),
      footer: shopFooter(shop, WHY[row.purpose](shopName), row.purpose === "promotion" ? links.unsubscribe : undefined),
    }),
  };
}
