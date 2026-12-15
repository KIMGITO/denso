#!/usr/bin/env node
// scripts/check-env-split.mjs  (npm run check:envs)
// Test and live must not share keys. This compares the server secrets of the two Supabase
// projects, their sign-in settings and the GitHub variables, and lists every problem.
// The rules and the full key list are in docs/ENVIRONMENTS.md; keep the two in step.
//
// Reads the live keys from ~/denso-secrets/live/app.env (or $DENSO_LIVE_ENV): NEW_SUPABASE_ACCESS_TOKEN,
// PAYSTACK_TEST_SECRET_KEY / PAYSTACK_LIVE_SECRET_KEY to tell which Paystack mode is set, and
// RESEND_API_KEY to look inside the live Resend account. Test keys come from .env.test:
// TEST_SUPABASE_ACCESS_TOKEN and RESEND_TEST_API_KEY. There is no project .env any more.
// Supabase only returns a hash of each secret, so no secret value is printed or compared in clear.
// Exit code 1 when anything must be fixed.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";

const PROJECTS = {
  test: { ref: "alydvbkyxylthxmwsibe", domain: "interlockingblockbuilders.co.ke", token: "TEST_SUPABASE_ACCESS_TOKEN" },
  live: { ref: "eotlehntswllsvzhtioy", domain: "denso.co.ke", token: "NEW_SUPABASE_ACCESS_TOKEN" },
};

// Telegram and phone push may be shared (owner's rule, 2026-12-09). Email may not: test has its
// own new Resend account, live has its own (owner, 2026-12-09). Paystack's sender IP list is
// Paystack's, not ours, so it is the same everywhere. SMTP_PORT is just a number.
export const MAY_SHARE = new Set([
  "SMTP_PORT", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "FIREBASE_SERVICE_ACCOUNT", "PAYSTACK_ALLOWED_IPS",
  "VITE_AI_NAME",
]);

// Code stops working without these (see docs/ENVIRONMENTS.md for which function reads each).
export const REQUIRED = [
  "GOOGLE_CLIENT_ID", "GOOGLE_DESKTOP_CLIENT_ID", "GOOGLE_DESKTOP_CLIENT_SECRET", "PLATFORM_PAYSTACK_SECRET_KEY", "PAYSTACK_ALLOWED_IPS",
  "RESEND_API_KEY", "RESEND_WEBHOOK_SECRET", "SENDER_EMAIL", "EMAIL_UNSUB_SECRET",
  "PUBLIC_WEBSITE_URL", "FIREBASE_SERVICE_ACCOUNT", "FCM_WEBHOOK_SECRET",
  "CF_SAAS_API_TOKEN", "CF_SAAS_ZONE_ID",
];
// Supabase sets these itself on every project.
const BUILT_IN = new Set(["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_DB_URL",
  "SUPABASE_JWKS", "SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_SECRET_KEYS"]);

const LIVE_ENV = process.env.DENSO_LIVE_ENV || `${homedir()}/denso-secrets/live/app.env`;
const TEST_ENV = ".env.test";

function readEnv(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}
const sha = (s) => createHash("sha256").update(s).digest("hex");

async function api(token, path) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

async function main() {
  // Live first, then test: a test-only key (TEST_*, RESEND_TEST_API_KEY) always comes from .env.test.
  const live = readEnv(LIVE_ENV), test = readEnv(TEST_ENV);
  const env = { ...live, TEST_SUPABASE_ACCESS_TOKEN: test.TEST_SUPABASE_ACCESS_TOKEN || live.TEST_SUPABASE_ACCESS_TOKEN,
    RESEND_TEST_API_KEY: test.RESEND_TEST_API_KEY };
  const fileOf = (key) => (key.startsWith("TEST_") || key === "RESEND_TEST_API_KEY" ? TEST_ENV : LIVE_ENV);
  const problems = [];
  const warnings = [];
  const data = {};
  for (const [name, p] of Object.entries(PROJECTS)) {
    const token = env[p.token];
    if (!token) { problems.push(`${name}: ${p.token} is not in ${fileOf(p.token)}, cannot read the project`); continue; }
    let secrets, auth;
    try {
      secrets = Object.fromEntries((await api(token, `${p.ref}/secrets`)).map((s) => [s.name, s.value]));
      auth = await api(token, `${p.ref}/config/auth`);
    } catch (e) {
      // A dead token on one side must not hide what is wrong on the other.
      problems.push(`${name}: could not read the project with ${p.token} (${e.message})${/HTTP 401/.test(e.message) ? ". The token is no longer valid: make a new one" : ""}`);
      continue;
    }
    data[name] = { secrets, auth };

    for (const key of REQUIRED) if (!secrets[key]) problems.push(`${name}: secret ${key} is missing`);

    if (!String(auth.site_url ?? "").startsWith(`https://app.${p.domain}`))
      problems.push(`${name}: sign-in Site URL is ${auth.site_url}, expected https://app.${p.domain}`);
    for (const u of String(auth.uri_allow_list ?? "").split(",").filter(Boolean))
      if (!u.includes(p.domain)) problems.push(`${name}: sign-in redirect ${u} is not on ${p.domain}`);
      else if (!u.startsWith("https://")) warnings.push(`${name}: sign-in redirect ${u} is not https`);

    if (secrets.GOOGLE_CLIENT_ID && auth.external_google_client_id && sha(auth.external_google_client_id) !== secrets.GOOGLE_CLIENT_ID)
      problems.push(`${name}: GOOGLE_CLIENT_ID secret differs from the Google client on Supabase sign-in`);

    const pay = secrets.PLATFORM_PAYSTACK_SECRET_KEY;
    const mode = pay === (env.PAYSTACK_LIVE_SECRET_KEY && sha(env.PAYSTACK_LIVE_SECRET_KEY)) ? "live"
      : pay === (env.PAYSTACK_TEST_SECRET_KEY && sha(env.PAYSTACK_TEST_SECRET_KEY)) ? "test" : "unknown";
    if (name === "test" && mode === "live") problems.push("test: Paystack key is the LIVE key (real money)");
    if (name === "live" && mode === "test") warnings.push("live: Paystack key is the TEST key, platform payments are not real");
    console.log(`${name.padEnd(4)} ${p.ref}  Paystack=${mode}  Google sign-in=${auth.external_google_enabled ? "on" : "off"}`);
  }

  if (data.test && data.live) {
    for (const key of Object.keys(data.test.secrets)) {
      if (BUILT_IN.has(key) || MAY_SHARE.has(key)) continue;
      if (data.live.secrets[key] && data.live.secrets[key] === data.test.secrets[key])
        problems.push(`secret ${key} has the SAME value on test and live`);
    }
    const g = [data.test.auth.external_google_client_id, data.live.auth.external_google_client_id];
    if (g[0] && g[0] === g[1]) problems.push("test and live use the same Google sign-in client");
  }

  // Email: each side has its own Resend account. Supabase gives only hashes, so the keys in the env files
  // are matched to each project first, then each account is asked which domains and webhooks it has.
  const RESEND_KEYS = { test: "RESEND_TEST_API_KEY", live: "RESEND_API_KEY" };
  const resendDomains = {};
  for (const [name, envKey] of Object.entries(RESEND_KEYS)) {
    const key = env[envKey];
    const p = PROJECTS[name];
    if (!data[name]) continue;
    if (!key) { warnings.push(`${name}: ${envKey} not in ${fileOf(envKey)}, its Resend account was not checked`); continue; }
    if (sha(key) !== data[name].secrets.RESEND_API_KEY) {
      problems.push(`${name}: ${envKey} in ${fileOf(envKey)} is not the RESEND_API_KEY on the ${name} project`);
      continue;
    }
    const get = async (path) => {
      const res = await fetch(`https://api.resend.com/${path}`, { headers: { Authorization: `Bearer ${key}` } });
      if (!res.ok) throw new Error(`Resend ${path}: HTTP ${res.status} (the key needs Full access)`);
      return (await res.json()).data ?? [];
    };
    try {
      const domains = (await get("domains")).map((d) => d.name);
      resendDomains[name] = new Set(domains);
      const other = name === "test" ? PROJECTS.live : PROJECTS.test;
      if (!domains.includes(p.domain)) problems.push(`${name}: Resend account has no ${p.domain} domain`);
      if (domains.some((d) => d === other.domain || d.endsWith(`.${other.domain}`)))
        problems.push(`${name}: Resend account still holds ${other.domain} (it belongs to the other system)`);
      const hooks = (await get("webhooks")).map((w) => w.endpoint);
      const own = `https://${p.ref}.supabase.co/functions/v1/email-webhook`;
      if (!hooks.includes(own)) problems.push(`${name}: Resend has no webhook to ${own}`);
      for (const h of hooks) if (h !== own) problems.push(`${name}: Resend webhook ${h} is not this project's`);
    } catch (e) {
      problems.push(`${name}: ${e.message}`);
    }
  }
  if (resendDomains.test && resendDomains.live) {
    const both = [...resendDomains.test].filter((d) => resendDomains.live.has(d));
    if (both.length) problems.push(`test and live keys open the SAME Resend account (${both.join(", ")})`);
  }

  try {
    const vars = JSON.parse(execFileSync("gh", ["api", "repos/{owner}/{repo}/actions/variables", "--jq", ".variables"], { encoding: "utf8" }));
    const v = Object.fromEntries(vars.map((x) => [x.name, x.value]));
    if (!v.TEST_VITE_GOOGLE_CLIENT_ID) problems.push("GitHub: variable TEST_VITE_GOOGLE_CLIENT_ID is missing");
    if (v.VITE_GOOGLE_CLIENT_ID && v.VITE_GOOGLE_CLIENT_ID === v.TEST_VITE_GOOGLE_CLIENT_ID)
      problems.push("GitHub: VITE_GOOGLE_CLIENT_ID (live) and TEST_VITE_GOOGLE_CLIENT_ID are the same client");
    if (data.test && v.TEST_VITE_GOOGLE_CLIENT_ID && sha(v.TEST_VITE_GOOGLE_CLIENT_ID) !== data.test.secrets.GOOGLE_CLIENT_ID)
      problems.push("test: website client (TEST_VITE_GOOGLE_CLIENT_ID) differs from the GOOGLE_CLIENT_ID secret");
    if (data.live && v.VITE_GOOGLE_CLIENT_ID && data.live.secrets.GOOGLE_CLIENT_ID && sha(v.VITE_GOOGLE_CLIENT_ID) !== data.live.secrets.GOOGLE_CLIENT_ID)
      problems.push("live: website client (VITE_GOOGLE_CLIENT_ID) differs from the GOOGLE_CLIENT_ID secret");
  } catch (e) {
    warnings.push(`GitHub variables not checked (${e.message.split("\n")[0]})`);
  }

  for (const w of warnings) console.log(`WARN  ${w}`);
  for (const p of problems) console.log(`FIX   ${p}`);
  console.log(problems.length ? `\n${problems.length} to fix. See docs/ENVIRONMENTS.md.` : "\nTest and live are kept apart.");
  process.exit(problems.length ? 1 : 0);
}

main().catch((e) => { console.error(e.message); process.exit(2); });
