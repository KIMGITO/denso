#!/usr/bin/env node
// Google Search Console from the command line, for denso.co.ke (or any site the key can see).
//
//   node scripts/search-console.mjs sites              which sites the key can use
//   node scripts/search-console.mjs submit [site]      (re)submit <site>/sitemap.xml
//   node scripts/search-console.mjs status [site]      sitemap read date + pages found,
//                                                      then whether Google has each page indexed
//   node scripts/search-console.mjs dns-token [site]   the TXT record that makes the key an owner
//   node scripts/search-console.mjs verify [site]      after that TXT is in DNS: Google checks it,
//                                                      the key becomes a verified owner, and the
//                                                      Domain property sc-domain:<site> is added
//
// [site] defaults to denso.co.ke. The Search Console property is found by itself: the Domain
// property (sc-domain:denso.co.ke) if the key has it, otherwise https://denso.co.ke/.
//
// The key is a Google Cloud service account (setup: docs/operations/search-console-api.md):
//   GSC_SERVICE_ACCOUNT_JSON   the key file's contents (CI secret), or
//   GSC_SERVICE_ACCOUNT_FILE   its path (default ~/denso-secrets/shared/search-console-key.json)
//
// Google does not let programs press "Request indexing"; that stays a person's button.
// No packages needed: the sign-in token is signed with Node's own crypto.

import { createSign } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const SCOPE = "https://www.googleapis.com/auth/webmasters https://www.googleapis.com/auth/siteverification";
const DEFAULT_HOST = "denso.co.ke";
const DEFAULT_KEY = join(homedir(), "denso-secrets", "shared", "search-console-key.json");

function fail(msg) {
  console.error(`search-console: ${msg}`);
  process.exit(1);
}

function loadKey() {
  let raw = process.env.GSC_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    const file = process.env.GSC_SERVICE_ACCOUNT_FILE || DEFAULT_KEY;
    if (!existsSync(file)) fail(`no key: set GSC_SERVICE_ACCOUNT_JSON or put the key file at ${file}`);
    raw = readFileSync(file, "utf8");
  }
  let key;
  try { key = JSON.parse(raw); } catch { fail("the key is not valid JSON"); }
  if (!key.client_email || !key.private_key) fail("the key has no client_email or private_key");
  return key;
}

const b64url = (v) => Buffer.from(v).toString("base64url");

async function getToken(key) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: key.client_email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${head}.${claim}`);
  const jwt = `${head}.${claim}.${signer.sign(key.private_key).toString("base64url")}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) fail(`Google refused the key (${res.status}): ${body.error_description || body.error || "no token"}`);
  return body.access_token;
}

async function api(token, method, url, json) {
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(json ? { "content-type": "application/json" } : {}) },
    body: json ? JSON.stringify(json) : undefined,
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const why = body.error?.message || text || res.statusText;
    if (res.status === 403) fail(`no access (${why}). Add the key's email as a Full user in Search Console (Settings > Users and permissions).`);
    fail(`${method} ${url} answered ${res.status}: ${why}`);
  }
  return body;
}

const WM = "https://www.googleapis.com/webmasters/v3";

async function listSites(token) {
  const body = await api(token, "GET", `${WM}/sites`);
  return (body.siteEntry || []).filter((s) => s.permissionLevel !== "siteUnverifiedUser");
}

async function findProperty(token, host) {
  const sites = await listSites(token);
  const wanted = [`sc-domain:${host}`, `https://${host}/`, `http://${host}/`];
  for (const w of wanted) {
    const hit = sites.find((s) => s.siteUrl === w);
    if (hit) return { property: hit.siteUrl, base: `https://${host}` };
  }
  fail(`the key can't see ${host}. It sees: ${sites.map((s) => s.siteUrl).join(", ") || "nothing"}. `
    + "Add the key's email as a Full user on that property in Search Console.");
}

const fmt = (d) => (d ? new Date(d).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "never");

async function sitemapStatus(token, property, sitemapUrl) {
  const p = encodeURIComponent(property), s = encodeURIComponent(sitemapUrl);
  return api(token, "GET", `${WM}/sites/${p}/sitemaps/${s}`);
}

async function main() {
  const [cmd, hostArg] = process.argv.slice(2);
  const host = (hostArg || DEFAULT_HOST).replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!["sites", "submit", "status", "dns-token", "verify"].includes(cmd || "")) {
    console.log("usage: node scripts/search-console.mjs sites | submit [site] | status [site] | dns-token [site] | verify [site]");
    process.exit(cmd ? 1 : 0);
  }
  const key = loadKey();
  const token = await getToken(key);

  if (cmd === "sites") {
    const sites = await listSites(token);
    if (!sites.length) console.log(`No sites yet. Add ${key.client_email} in Search Console, or run dns-token then verify.`);
    for (const s of sites) console.log(`${s.siteUrl}  (${s.permissionLevel})`);
    return;
  }

  // Site Verification API: the key verifies the domain itself with a DNS TXT record, for when
  // Search Console's "Add user" refuses service-account emails ("email not found").
  const SV = "https://www.googleapis.com/siteVerification/v1";
  const site = { type: "INET_DOMAIN", identifier: host };
  if (cmd === "dns-token") {
    const r = await api(token, "POST", `${SV}/token`, { site, verificationMethod: "DNS_TXT" });
    console.log(r.token);
    return;
  }
  if (cmd === "verify") {
    await api(token, "POST", `${SV}/webResource?verificationMethod=DNS_TXT`, { site });
    await api(token, "PUT", `${WM}/sites/${encodeURIComponent(`sc-domain:${host}`)}`);
    console.log(`Verified: ${key.client_email} owns ${host}; property sc-domain:${host} added.`);
    return;
  }

  const { property, base } = await findProperty(token, host);
  const sitemapUrl = `${base}/sitemap.xml`;

  if (cmd === "submit") {
    await api(token, "PUT", `${WM}/sites/${encodeURIComponent(property)}/sitemaps/${encodeURIComponent(sitemapUrl)}`);
    console.log(`Submitted ${sitemapUrl} to ${property}. Google reads it within hours to a few days.`);
    return;
  }

  // status
  const sm = await sitemapStatus(token, property, sitemapUrl);
  const found = (sm.contents || []).reduce((n, c) => n + Number(c.submitted || 0), 0);
  console.log(`${sitemapUrl} (${property})`);
  console.log(`  last submitted  ${fmt(sm.lastSubmitted)}`);
  console.log(`  last read       ${fmt(sm.lastDownloaded)}${sm.isPending ? " (a new read is waiting)" : ""}`);
  console.log(`  pages found     ${found}`);
  console.log(`  errors ${sm.errors || 0}, warnings ${sm.warnings || 0}`);

  const xml = await (await fetch(sitemapUrl)).text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  console.log(`  pages in the file now: ${urls.length}${urls.length !== found ? "  <- Google has not read the new file yet" : ""}`);
  console.log("");
  for (const url of urls) {
    const r = await api(token, "POST", "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
      { inspectionUrl: url, siteUrl: property });
    const ix = r.inspectionResult?.indexStatusResult || {};
    const mark = ix.verdict === "PASS" ? "indexed " : "not yet ";
    console.log(`  ${mark} ${url.replace(base, "") || "/"}  ${ix.coverageState || ""}${ix.lastCrawlTime ? `, crawled ${fmt(ix.lastCrawlTime)}` : ""}`);
  }
}

main().catch((e) => fail(`${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ""}`));
