# denso.co.ke pages, Get found and email replies: steps 1 to 12

2026-12-05. These are the steps to make the work live, in the order they must run. **You:** means only the owner can do it (accounts, DNS, Resend, Google, Bing). The short version is the top item of [TO_FINISH.md](TO_FINISH.md); this file explains each step. Tick the steps there as you finish them.

Design: [superpowers/specs/2026-12-05-platform-pages-get-found-design.md](superpowers/specs/2026-12-05-platform-pages-get-found-design.md). Plan: [superpowers/plans/2026-12-05-platform-pages-get-found.md](superpowers/plans/2026-12-05-platform-pages-get-found.md).

## What was built (not live yet)

- `denso.co.ke/` is a home page that leads to "Start free trial". `/plans` is its own page with a monthly/yearly switch and a comparison table.
- `/terms`, `/privacy`, `/license` share the platform header and footer and have a section list. `/legal/terms` forwards to `/terms`.
- `/shops` always answers (a polite page when no shop is listed). The sitemap lists `/`, `/plans`, `/terms`, `/privacy`, `/license`, and `/shops` while the directory is on.
- Console > Settings > **Get found**: a guide for getting denso.co.ke listed on Google and Bing.
- Shops' own Get found (Website > Search engines) has clearer wording.
- Database: migration `20261231002_platform_get_found.sql`. Edge function: new `platform_launch_check` and `platform_indexnow` actions in `website-domain`.

## Why email replies do not show

Every email carries a Reply-To such as `orders+<shop key>@mail.denso.co.ke`. `mail.denso.co.ke` has **no MX record** (checked on 2026-12-05 through Cloudflare, Google and 1.1.1.1). Without it, replies never reach Resend, so Resend's Receiving page is empty and the app's Inbox is empty too. The webhook that files replies into the app is deployed and answering on both test and live. Steps 1 to 5 fix this.

---

## Part A. Email replies (steps 1 to 5)

### 1. **You:** turn on Receiving in Resend
Resend > Domains > open `mail.denso.co.ke` > Receiving > turn **Enable Receiving** on. Resend shows an MX record: copy its value (a mail server name).
*Worked when:* the domain page shows an MX record to add.

### 2. **You:** add the MX record in Cloudflare
Cloudflare > `denso.co.ke` > DNS > Add record: Type **MX**, Name **mail**, Mail server = the value from step 1, Priority **10**, then Save. Back in Resend press **I've added the record**.
*Worked when:* Resend shows the MX record as **Verified** (can take a few minutes). Check from a terminal: `dig +short MX mail.denso.co.ke` prints a line.

### 3. **You:** webhook event and API key
Resend > Webhooks > the `email-webhook` endpoint > tick **email.received** (keep the others). Resend > API Keys: the key stored as `RESEND_API_KEY` must be **Full access**. If it is Sending access, create a full-access key and run `npx supabase secrets set RESEND_API_KEY=re_...`.
*Worked when:* the endpoint lists `email.received`, and the key shows Full access.

### 4. **You:** receiving domain in the Console
Console > Email > Mailboxes > "Domain that receives mail" should read `mail.denso.co.ke`. If it is empty, type it and Save (if Save fails, first do the "Email: receiving domain won't save" steps lower in TO_FINISH.md).
*Worked when:* it says saved and the "receiving is not switched on" notice is gone.

### 5. Test a reply
Send a receipt or other email from a shop to your own address, then reply to it.
*Worked when:* within a minute the reply shows in Resend > Receiving, then in that shop's Email > Inbox.
*If it does not:* Resend > Receiving empty means the MX record (steps 1 and 2) is not working yet. Resend shows it but the Inbox is empty means check steps 3 and 4 and the `email-webhook` logs.

---

## Part B. Put the new pages live (steps 6 to 9)

### 6. Apply the database change
```
bash scripts/db-push.sh
bash scripts/check-live-grants.sh
```
*Worked when:* the grants script prints no problems. This adds `20261231002` (the platform status table and IndexNow key).

### 7. Deploy the edge function
```
npx supabase functions deploy website-domain
```
*Worked when:* `npx supabase functions list` shows a new `website-domain` version. Without a login, `curl -s -X POST https://<project>.supabase.co/functions/v1/website-domain -d '{"action":"platform_launch_check"}'` must answer an error (401 or 403), never 200.

### 8. Deploy the website
```
bash scripts/deploy-web.sh
```
*Worked when:*
- https://denso.co.ke/ shows "Start free trial".
- https://denso.co.ke/plans shows the plans and a comparison table.
- https://denso.co.ke/terms shows the section list at the side.
- https://denso.co.ke/shops shows a page, not "Nothing here".
- https://denso.co.ke/legal/terms forwards to /terms.
- https://denso.co.ke/sitemap.xml lists `/`, `/plans`, `/terms`, `/privacy`, `/license`.
- Look at the home page on a phone once: it was not checked at phone width during the build.

### 9. Ship an app release
The Console is part of the app, so the new Get found tab needs a release. Use your usual release command (`npm run ship` for test, then `npm run promote`).
*Worked when:* Console > Settings shows a fourth tab, **Get found**.

---

## Part C. Get denso.co.ke listed (steps 10 to 12)

How it works: Google and Bing read the sitemap, visit the pages, and decide whether to list them. This usually takes days to weeks, and pressing buttons again does not speed it up. You can see what Google lists by searching `site:denso.co.ke` on Google.

### 10. **You:** check the live site
Console > Settings > Get found > **Check live site**.
*Worked when:* all six lines are green: opens over https, http:// goes to https://, pages name the home address, search engines may list it, robots.txt is right, sitemap lists the pages. Red lines say what is wrong.

### 11. **You:** Google Search Console
1. Open https://search.google.com/search-console and Add property > **Domain** > `denso.co.ke`.
2. Verify with the TXT record Google shows, added in Cloudflare DNS (name `@`). A Google verification TXT is already on the domain, so it may already be verified.
3. Sitemaps > paste `https://denso.co.ke/sitemap.xml` > Submit. (The Get found screen has a copy button for it.)
4. URL inspection > paste `https://denso.co.ke/` > **Request indexing**. Do the same for `/plans`. The screen lists every page with a copy button.

*Worked when:* Sitemaps shows the sitemap as Success.

### 12. **You:** Bing and recording the result
1. Console > Get found > **Send pages**. This tells Bing, Yandex and others about every page (IndexNow). It says "Sent" and the time, never "listed".
2. Bing Webmaster Tools (https://www.bing.com/webmasters) > Import from Google Search Console.
3. After a few days, open Search Console > Pages, and pick what it says in the **What Google shows** picker on the Get found screen (Sitemap sent, Discovered, Read not listed, Listed, Left out, Problem). Do the same for Bing.

*Worked when:* the pickers show your choice with its date, and `site:denso.co.ke` on Google starts returning pages. If pages stay "Read, not listed", step 4 on the Get found screen explains the usual reasons.

---

## Known gaps (deferred)

- The new pages were not seen on a real phone; check once after step 8.
- The two new `website-domain` actions have not run against a deployed function; steps 7 and 10 are the first real test.
- The sitemap has no `lastmod` dates, because these pages have no real change dates.
