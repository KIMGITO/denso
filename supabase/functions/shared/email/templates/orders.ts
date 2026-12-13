// Website order emails (business look), moved here from customerEmails.ts (20261218003).
// Figures come from the order row (fn_email_order_payload), the record the books use.
// "Payment received" is queued only when the order's payment is confirmed (status 'paid' set by
// the payment callback), never when a payment prompt is sent.
import type { Block, Total } from "../blocks.ts";
import { clock, day, money, num, qty, str } from "../format.ts";
import type { Ctx, Template } from "../types.ts";

const n = (c: Ctx): string => (c.p.orderNumber ? `#${c.p.orderNumber}` : "");
const pickup = (c: Ctx): boolean => c.p.fulfilment === "pickup";
const statusPage = (c: Ctx): string | undefined => (c.links.site && c.p.trackingPath ? `${c.links.site}${c.p.trackingPath}` : undefined);
/** The order's own status link, which needs no sign-in; the account's list for an older order without one. */
const ordersPage = (c: Ctx): string | undefined => statusPage(c) ?? (c.links.site ? `${c.links.site}/account/orders` : undefined);
const deliverTo = (c: Ctx): string => [c.p.address, c.p.zone].filter(Boolean).join(", ");

function orderItems(c: Ctx): Block {
  const fee = num(c.p.deliveryFee);
  const discount = num(c.p.discount);
  const totals: Total[] = [
    { label: "Items", amount: money(c.p.subtotal) },
    ...(fee > 0 ? [{ label: "Delivery", amount: money(fee) }] : []),
    ...(discount > 0 ? [{ label: c.p.promoCode ? `Discount (${c.p.promoCode})` : "Discount and points", amount: money(-discount) }] : []),
    { label: "Total", amount: money(c.p.total), strong: true },
  ];
  return {
    t: "items",
    lines: (c.p.items ?? []).map((i) => ({
      name: str(i.name),
      detail: `${qty(i.quantity)}${i.unit ? " " + i.unit : ""} x ${money(i.unitPrice)}`,
      amount: money(i.lineTotal),
    })),
    totals,
  };
}

const orderVars = (c: Ctx): Record<string, string> => ({ order_number: n(c), order_total: money(c.p.total) });

const CANCEL_REASON: Readonly<Record<string, string>> = {
  hold_expired: "We held your items for 30 minutes, but the payment didn't arrive, so the order was cancelled and the items went back on sale.",
  customer: "You cancelled this order.",
};
const CANCEL_OTHER = "The shop cancelled this order. If you have questions, reply to this email.";

const WHY_ORDER = "You're getting this because you ordered from {{business_name}}.";

const ORDER_TEMPLATES: Readonly<Record<string, Template>> = {
  order_placed: {
    text: {
      subject: "We got your order {{order_number}}",
      preheader: "Order {{order_number}}: {{order_total}}.",
      heading: "Thanks for your order",
      intro: "Hello {{first_name}},\n\nWe've received order **{{order_number}}**.",
      button: "View your order",
    },
    vars: orderVars,
    body: (c) => {
      const unpaid = c.p.status === "pending_payment" || c.p.status === "payment_failed";
      return [
        ...(unpaid && c.p.holdEndsAt
          ? [{ t: "notice", tone: "info", text: `We're holding your items until **${clock(c.p.holdEndsAt)}**. Please finish paying by then to keep them.` } as Block]
          : []),
        orderItems(c),
        { t: "facts", rows: [[pickup(c) ? "Pickup from" : "Delivery to", pickup(c) ? c.businessName : deliverTo(c)]] },
      ];
    },
    link: ordersPage,
    why: WHY_ORDER,
  },
  payment_received: {
    text: {
      subject: "Payment received for order {{order_number}}",
      preheader: "{{amount_paid}} received. This is your receipt.",
      heading: "Payment received",
      intro: "Hello {{first_name}},\n\nThank you. We've received **{{amount_paid}}** for order **{{order_number}}**. This email is your receipt.",
      button: "Track your order",
    },
    vars: (c) => ({ ...orderVars(c), amount_paid: money(c.p.total), receipt_number: str(c.p.receiptNumber) || n(c) }),
    body: (c) => [
      { t: "figure", label: "Amount paid", value: money(c.p.total), status: "Paid", tone: "good" },
      { t: "facts", rows: [["Receipt", str(c.p.receiptNumber)], ["Paid by", str(c.p.paymentMethod)], ["Reference", str(c.p.paymentReference)], ["Date", day(c.p.createdAt)]] },
      orderItems(c),
      { t: "small", text: pickup(c) ? "We'll email you when it's ready to collect." : "We'll email you when it's on its way." },
    ],
    link: ordersPage,
    why: WHY_ORDER,
  },
  payment_failed: {
    text: {
      subject: "Payment for order {{order_number}} didn't go through",
      preheader: "No money was taken.",
      heading: "Your payment didn't go through",
      intro: "Hello {{first_name}},\n\nWe couldn't take the payment for order **{{order_number}}**. No money was taken.",
      button: "Try again",
    },
    vars: orderVars,
    body: (c) => (c.p.holdEndsAt ? [{ t: "p", text: `Your items are held until **${clock(c.p.holdEndsAt)}**. You can try again before then.` }] : []),
    link: ordersPage,
    why: WHY_ORDER,
  },
  order_preparing: {
    text: {
      subject: "We're preparing order {{order_number}}",
      preheader: "Good news: we've started on it.",
      heading: "We're preparing your order",
      intro: "Hello {{first_name}},\n\nGood news: we've started preparing order **{{order_number}}**.",
      button: "Track your order",
    },
    vars: orderVars,
    body: (c) => [{ t: "p", text: pickup(c) ? "We'll email you as soon as it's ready to collect." : "We'll email you when a rider is on the way." }],
    link: ordersPage,
    why: WHY_ORDER,
  },
  out_for_delivery: {
    text: {
      subject: "Order {{order_number}} is on its way",
      preheader: "{{rider_name}} is bringing it.",
      heading: "Your order is on its way",
      intro: "Hello {{first_name}},\n\nOrder **{{order_number}}** has left the shop.",
      button: "Track your order",
    },
    vars: (c) => ({ ...orderVars(c), rider_name: str(c.p.rider) || "Our rider" }),
    body: (c) => [
      { t: "facts", rows: [["Rider", str(c.p.rider)], ["Delivering to", deliverTo(c)]] },
      ...(c.brand.contacts.length ? [{ t: "small", text: `Questions? Call us on ${c.p.shop?.phone ?? c.brand.contacts[0]}.` } as Block] : []),
    ],
    link: ordersPage,
    why: WHY_ORDER,
  },
  ready_for_pickup: {
    text: {
      subject: "Order {{order_number}} is ready for pickup",
      preheader: "Packed and ready.",
      heading: "Your order is ready",
      intro: "Hello {{first_name}},\n\nOrder **{{order_number}}** is packed and ready to collect. Please bring your order number.",
    },
    vars: orderVars,
    body: (c) => [{ t: "facts", rows: [["Collect from", [c.businessName, c.p.shop?.address].filter(Boolean).join(", ")], ["Phone", str(c.p.shop?.phone)]] }],
    why: WHY_ORDER,
  },
  order_completed: {
    text: {
      subject: "Order {{order_number}} is complete",
      preheader: "Thank you for shopping with us.",
      heading: "Thank you for shopping with us",
      intro: "Hello {{first_name}},\n\nOrder **{{order_number}}** is complete. We hope you enjoy it.",
      button: "Shop again",
    },
    vars: orderVars,
    link: (c) => (c.links.site ? `${c.links.site}/shop` : undefined),
    why: WHY_ORDER,
  },
  order_cancelled: {
    text: {
      subject: "Order {{order_number}} was cancelled",
      preheader: "No money was taken for it.",
      heading: "Your order was cancelled",
      intro: "Hello {{first_name}},\n\nOrder **{{order_number}}** was cancelled.",
      button: "Order again",
    },
    vars: orderVars,
    body: (c) => [
      { t: "p", text: CANCEL_REASON[str(c.p.cancelReason)] ?? CANCEL_OTHER },
      ...(num(c.p.pointsUsed) > 0 ? [{ t: "p", text: "Any points you used are back in your account." } as Block] : []),
      { t: "small", text: "No money was taken for it." },
    ],
    link: (c) => (c.links.site ? `${c.links.site}/cart` : undefined),
    why: WHY_ORDER,
  },
  review_request: {
    text: {
      subject: "How was order {{order_number}}?",
      preheader: "A minute of your time helps other shoppers.",
      heading: "How was your order from {{business_name}}?",
      intro: "Hello {{first_name}},\n\nThank you for order **{{order_number}}**. Would you take a minute to rate us? Your review helps other shoppers and helps us do better.",
      button: "Rate us",
      note: "Something wrong with the order? Just reply to this email.",
    },
    vars: orderVars,
    link: (c) => (c.links.site ? `${c.links.site}/reviews` : undefined),
    why: WHY_ORDER,
  },
  welcome: {
    text: {
      subject: "Welcome to {{business_name}}",
      preheader: "Your account is ready.",
      heading: "Welcome to {{business_name}}",
      intro: "Hello {{first_name}},\n\nYour account is ready. You can now order online, track your orders and collect points on every purchase.",
      button: "Start shopping",
    },
    link: (c) => (c.links.site ? `${c.links.site}/shop` : undefined),
    why: "You're getting this because you made an account at {{business_name}}.",
  },
};

const GUEST_NOTE = "You ordered as a guest, so you have no account. Keep this link, or use your order number and phone number on our Track page or with our support.";
/** The order and delivery emails. A review request is not one. */
const TRACKED = new Set(["order_placed", "payment_received", "payment_failed", "order_preparing", "out_for_delivery", "ready_for_pickup", "order_completed", "order_cancelled"]);

function tracked(t: Template): Template {
  return {
    ...t,
    body: (c) => {
      const url = statusPage(c);
      // Some emails' own button goes elsewhere (shop again, order again) or they have none.
      const ownButton = !!t.text.button && t.link?.(c) === url;
      return [
        ...(t.body?.(c) ?? []),
        ...(url && !ownButton ? [{ t: "button", label: "View order status", href: url } as Block] : []),
        ...(c.p.guest ? [{ t: "notice", tone: "info", text: GUEST_NOTE } as Block] : []),
      ];
    },
  };
}

export const ORDERS: Readonly<Record<string, Template>> = Object.fromEntries(
  Object.entries(ORDER_TEMPLATES).map(([kind, t]) => [kind, TRACKED.has(kind) ? tracked(t) : t]),
);
