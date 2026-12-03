# Decisions, 2026-12-03: Denso domains, shop SEO, branded email

Taken without stopping to ask (unattended-work rule). Each can be reversed; the report is
[DENSO_DOMAINS_SEO_EMAIL.md](DENSO_DOMAINS_SEO_EMAIL.md).

1. **No live changes.** No DNS, Cloudflare, Resend, Supabase or deploy changes were made. `website/wrangler.jsonc` routes were not edited: a route on the `denso.co.ke` zone fails the deploy until the zone is in the account. The exact block is in the report, section 2.
2. **Up to 5 own addresses per shop**, one home. Enough for `kitchen.co.ke` + `www.kitchen.co.ke` + a couple of old domains; keeps the $0.10/hostname cost bounded per shop.
3. **The first own address becomes the home** once it works (as before, when an own domain always won), unless the shop chose its free subdomain. Existing own domains became their shop's home in the migration.
4. **Stale hostname claims are released after 14 days** if never made to work, so a shop can't hold a domain it doesn't control. Working addresses are never released.
5. **Bare (apex) domains are allowed** but the app warns that the shop's DNS host must offer CNAME flattening/ALIAS/ANAME, and suggests `www`. Apex proxying is Enterprise-only, so it is not promised.
6. **Category pages at `/categories/<name>`** (new indexable pages), and every internal category link now points there. `/shop?category=` keeps working for old links.
7. **Campaign pages are listed while running** and 404 when ended (the brief asks for published promotional pages in sitemaps). Old `/promo/` links stay unlisted. If the campaign lookup fails, the page loads unlisted rather than 404.
8. **Keywords are stored as a writer's note, never output** as a meta tag (search engines ignore it; the brief says "editorial guidance").
9. **Hiding a shop from search keeps robots.txt open** and uses `noindex` everywhere, because a blocked page can still be listed from links.
10. **Removed the business-level AggregateRating** on /reviews: Google ignores a business's ratings of itself on its own site. Product ratings stay (real customer reviews).
11. **"Powered by" stays per plan** (`plans.show_powered_by`), as the SaaS plans already decided (white-label is a Pro Plus perk). Its words and address stay platform settings (`platform_name`, `platform_domain`); a shop can't change them, and only `https://` links are written.
12. **Search Console API not built.** It needs each owner's Google OAuth consent and Google's verification of the app for the `webmasters` scope. Built instead: verification codes, guided steps, launch checks, IndexNow, and statuses the owner records. Submission is never shown as indexing.
13. **Branded email gated on `own_domain`** (the same paid add-on as own web addresses), because each sending domain uses one of the Resend plan's domains (10 on Pro, 1,000 on Scale).
14. **One sending domain per business.** Mail from it only while Resend says `verified`; never retried over SMTP; otherwise the platform address with the business name and reply-to (option C), which the app states plainly.
15. **Email-domain actions live in the existing `website-domain` function** (same auth, rate limit and nightly recheck) rather than a new function.
16. **Resend region `eu-west-1`** (nearest offered to Kenya), overridable with `RESEND_DOMAIN_REGION`.
17. **`www.<platform domain>` forwards to the bare domain**, so the platform has one address for search engines.
18. **The directory lists only shops that opted in**, are open on their plan, and are not hidden from search; it is off until the platform admin turns it on.
