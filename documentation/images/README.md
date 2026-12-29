# Screenshots

Taken 2026-12-11 from Denso POS v1.26.0 (test build) with the demo shop "Mama Njeri Mini Mart" on the test project. All names, phone numbers and amounts are demo data; no real customer appears.

Retake after a screen changes:

1. `npm run dev -- --port 5180` (uses the test project) and sign in data from `~/denso-secrets/test/demo-shop-login.txt`.
2. Run `node documentation/tools/capture_screens.mjs` and `node documentation/tools/capture_signin.mjs` from a folder that has `playwright` and `@supabase/supabase-js` installed (the scripts were written in `~/Projects/denso-ads/`, which has them). They write `documentation/images/screens/*.jpg`.
3. `python3 documentation/tools/add_figures.py` puts them under their headings.
4. Rebuild the PDFs (see the documentation rule in `CLAUDE.md`).
