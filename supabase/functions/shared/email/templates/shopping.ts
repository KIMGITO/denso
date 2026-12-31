// Website shopping emails (business look, 20261231088): the cart a signed-in shopper left, and a
// sold-out product they asked about coming back. Both follow "Order updates and reminders".
// Prices are today's (the reminder job reads products.price when it queues the email).
import type { Block } from "../blocks.ts";
import { money, qty, str } from "../format.ts";
import type { Ctx, Template } from "../types.ts";

const site = (c: Ctx, path: string): string | undefined => (c.links.site ? `${c.links.site}${path}` : undefined);
const itemCount = (c: Ctx): string => {
  const n = (c.p.items ?? []).length;
  return `${n} ${n === 1 ? "item" : "items"}`;
};

function cartItems(c: Ctx): Block {
  return {
    t: "items",
    lines: (c.p.items ?? []).map((i) => ({
      name: str(i.name),
      detail: `${qty(i.quantity)}${i.unit ? " " + i.unit : ""} x ${money(i.unitPrice)}`,
      amount: money(i.lineTotal),
    })),
    totals: [{ label: "Total", amount: money(c.p.total), strong: true }],
  };
}

export const SHOPPING: Readonly<Record<"cart_reminder" | "back_in_stock", Template>> = {
  cart_reminder: {
    text: {
      subject: "You left {{item_count}} in your cart",
      preheader: "Your cart at {{business_name}}: {{cart_total}}.",
      heading: "Still want these?",
      intro: "Hello {{first_name}},\n\nYour cart at {{business_name}} is saved. Prices below are today's.",
      button: "Go to your cart",
    },
    vars: (c) => ({ item_count: itemCount(c), cart_total: money(c.p.total) }),
    body: (c) => [cartItems(c)],
    link: (c) => site(c, "/cart"),
    why: "You're getting this because you added items to your cart at {{business_name}}.",
  },
  back_in_stock: {
    text: {
      subject: "{{product_name}} is back in stock",
      preheader: "{{product_name}} is back at {{business_name}}.",
      heading: "It's back",
      intro: "Hello {{first_name}},\n\n**{{product_name}}** is back at {{business_name}} for {{product_price}}. Stock can run out again, so order soon if you want it.",
      button: "See it in the shop",
    },
    vars: (c) => ({ product_name: str(c.p.productName), product_price: money(c.p.price) }),
    link: (c) => (c.p.productId ? site(c, `/products/${c.p.productId}`) : site(c, "/shop")),
    why: "You're getting this because you asked us to tell you when it was back.",
  },
};
