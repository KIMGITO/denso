# Google Search Console by computer: set-up

Date: 2026-12-30. For the owner. Script: `scripts/search-console.mjs`. CI step: "Resubmit sitemap to
Google" in `.github/workflows/deploy-web.yml`.

Once this is set up:

- after every live website deploy (`npm run promote`), CI resubmits `https://denso.co.ke/sitemap.xml`
  to Google, so new pages are seen without anyone opening Search Console;
- `npm run seo:google` shows when Google last read the sitemap, how many pages it found, and whether
  each page is indexed;
- `npm run seo:google:submit` resubmits by hand.

What it can't do: press **Request indexing**. Google keeps that button for people only.
Bing and other engines are told by IndexNow (Website > Search engines > Send pages), not by this.

## 1. Make the key (about 10 minutes)

1. Sign in at https://console.cloud.google.com with the Google account that owns the denso.co.ke
   Search Console property.
2. Create a project, for example `denso-search`. Its name doesn't matter.
3. APIs & Services > Library: search **Google Search Console API** and press **Enable**.
4. IAM & Admin > Service accounts > **Create service account**. Name `search-console`. Skip the
   two optional steps (no roles needed). Press **Done**.
5. Open the new account > **Keys** > Add key > Create new key > **JSON**. A file downloads.
6. Move it into the secrets folder (never into the project folder):

   ```bash
   mv ~/Downloads/denso-search-*.json ~/denso-secrets/shared/search-console-key.json
   chmod 600 ~/denso-secrets/shared/search-console-key.json
   echo "shared/search-console-key.json - Google Search Console service account key (CI secret GSC_SERVICE_ACCOUNT_JSON)" >> ~/denso-secrets/README.txt
   ```

7. Copy the account's email: it looks like `search-console@denso-search.iam.gserviceaccount.com`
   (shown on the Service accounts page, and as `client_email` in the file).

## 2. Let the key into Search Console (2 minutes)

1. https://search.google.com/search-console > the denso.co.ke property > **Settings** >
   **Users and permissions** > **Add user**.
2. Paste the email from step 1.7, permission **Full** (enough to submit sitemaps and inspect pages), **Add**.
   Only a verified owner of the property can add users: if Add fails, check Settings > Ownership
   verification says you are a verified owner.
3. Check from this computer: `node scripts/search-console.mjs sites` should list
   `sc-domain:denso.co.ke` (or `https://denso.co.ke/`). Then `npm run seo:google` shows the status.

### If Add user says "email not found"

Search Console often refuses service-account emails. The key can verify the domain itself instead
(done this way for denso.co.ke on 2026-12-30):

1. Enable the **Site Verification API** in the same Google Cloud project.
2. `node scripts/search-console.mjs dns-token` prints a `google-site-verification=...` value. Add it as a
   TXT record on the bare domain in Cloudflare DNS (denso.co.ke has one with the comment
   "Google Search Console: seo-service service account"; keep it, removing it ends the ownership).
3. `node scripts/search-console.mjs verify`: Google checks the record, the key becomes a verified owner
   and the Domain property `sc-domain:denso.co.ke` is added. `sites` then shows it as `siteOwner`.

## 3. Give the key to CI (2 minutes)

```bash
gh secret set GSC_SERVICE_ACCOUNT_JSON < ~/denso-secrets/shared/search-console-key.json
```

The next `npm run promote` shows "Submitted https://denso.co.ke/sitemap.xml" in the Deploy website
job. Until the secret is set, the step says "skipped" and the deploy carries on.

Then run `bash ~/denso-secrets/save-locked-copy.sh` and put the new `~/denso-secrets-<date>.tar.age`
off the computer.

## Changing or removing the key

- New key: make one in step 1.5, replace the file, run the `gh secret set` line again, then delete the
  old key on the Keys tab.
- Stop it: remove the user in Search Console and delete the service account. CI then logs a refusal
  and the deploy still succeeds.
- Limits: Google allows 2,000 page checks a day per property; `status` uses one per page in the sitemap.
