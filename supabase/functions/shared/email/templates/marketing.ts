// Customer messages and campaign adverts (business look). Adverts go only to customers who agreed
// to offers and always carry one-click unsubscribe (email-drain adds the link and headers).
import type { Block } from "../blocks.ts";
import { day, str } from "../format.ts";
import type { Ctx, Template } from "../types.ts";

function advertTarget(c: Ctx): string | undefined {
  if (c.p.link) return c.p.link;
  if (!c.links.site) return undefined;
  return c.p.landing ? `${c.links.site}/promotions/${encodeURIComponent(c.p.landing)}` : `${c.links.site}/shop`;
}

export const MARKETING: Readonly<Record<string, Template>> = {
  promotion: {
    text: {
      subject: "{{headline}}",
      preheader: "From {{business_name}}.",
      heading: "{{headline}}",
      intro: "Hello {{first_name}},",
      button: "Shop now",
    },
    vars: (c) => ({ headline: [str(c.p.headline) || c.businessName, c.p.discountLabel].filter(Boolean).join(": ") }),
    body: (c) => {
      const target = advertTarget(c);
      const image: Block[] = typeof c.p.image === "string" && c.p.image.startsWith("https://")
        ? [{ t: "image", src: c.p.image, alt: str(c.p.imageAlt) || str(c.p.headline), href: target }]
        : [];
      return [
        ...image,
        ...(c.p.body ? [{ t: "p" as const, text: str(c.p.body) }] : []),
        ...(c.p.endsAt ? [{ t: "small" as const, text: `Until ${day(c.p.endsAt)}.` }] : []),
      ];
    },
    link: advertTarget,
    why: "You're getting this because you agreed to offers from {{business_name}}.",
  },
  customer_message: {
    text: {
      subject: "A message from {{business_name}}",
      preheader: "From {{business_name}}.",
      heading: "A message from {{business_name}}",
      intro: "Hello {{first_name}},",
    },
    body: (c) => [{ t: "p", text: str(c.p.body) }],
    why: "You're getting this because you're a customer of {{business_name}}.",
  },
};
