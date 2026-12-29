// denso-test-downloads: the only way to get the Denso POS Test app.
//
// Test builds sit in a private R2 bucket (BUILDS). Nothing in it is public. This Worker hands
// them out only to people the TEST database says may have them (public.can_download_test_app():
// platform admins and active staff), using the caller's own sign-in token from the Test app.
//
//   GET /latest.json   Authorization: Bearer <test sign-in token>
//                      -> the update file, with every download address turned into a link that
//                         works for LINK_HOURS and only for that file.
//   GET /f/<key>?e=&s= -> the file, if the link is genuine and not expired. No sign-in needed,
//                         so Android's downloader and the desktop updater can fetch it.
//   cron               -> keeps the newest KEEP_BUILDS builds, deletes the rest.
//
// CI uploads builds to builds/<version>/ and latest.json last (release-and-deploy.yml).
// Settings: SUPABASE_URL, SUPABASE_ANON_KEY (test project, public values) in wrangler.jsonc;
// LINK_KEY is a Worker secret (random, set once by CI or by hand).

const LINK_HOURS = 6;
const KEEP_BUILDS = 3;
const AUTH_CACHE_SECONDS = 300;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, Accept, Cache-Control, Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors },
  });
}

const enc = new TextEncoder();

async function hmac(key, text) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(text)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256(text) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** true / false from the test database, cached a few minutes per token. */
async function allowed(env, token) {
  const cache = caches.default;
  const cacheKey = new Request(`https://auth-cache.invalid/${await sha256(token)}`);
  const hit = await cache.match(cacheKey);
  if (hit) return (await hit.text()) === "yes";

  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/can_download_test_app`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  if (res.status === 401 || res.status === 403) return false;
  if (!res.ok) throw new Error(`test database answered ${res.status}`);
  const ok = (await res.json()) === true;
  await cache.put(cacheKey, new Response(ok ? "yes" : "no", { headers: { "Cache-Control": `max-age=${AUTH_CACHE_SECONDS}` } }));
  return ok;
}

async function signedLink(env, origin, key) {
  const exp = Math.floor(Date.now() / 1000) + LINK_HOURS * 3600;
  const sig = await hmac(env.LINK_KEY, `${key}\n${exp}`);
  return `${origin}/f/${key.split("/").map(encodeURIComponent).join("/")}?e=${exp}&s=${sig}`;
}

/** Download addresses in latest.json are written as <anything>/f/<key>; re-issue them signed. */
async function signManifest(env, origin, manifest) {
  const sign = async (url) => {
    const at = url.indexOf("/f/");
    if (at < 0) throw new Error(`unexpected download address ${url}`);
    const key = url.slice(at + 3).split("/").map(decodeURIComponent).join("/");
    return signedLink(env, origin, key);
  };
  for (const p of Object.values(manifest.platforms ?? {})) p.url = await sign(p.url);
  if (manifest.android?.url) manifest.android.url = await sign(manifest.android.url);
  return manifest;
}

async function latest(request, env, url) {
  const auth = request.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return json(401, { error: "Sign in to Denso POS Test to get its updates." });
  let ok;
  try {
    ok = await allowed(env, token);
  } catch (e) {
    return json(503, { error: "Couldn't check your account. Try again in a minute." });
  }
  if (!ok) return json(403, { error: "This account can't download the Denso POS Test app. Ask the owner to add you to a business on the test system." });

  const obj = await env.BUILDS.get("latest.json");
  if (!obj) return json(404, { error: "No Denso POS Test build has been published yet." });
  const manifest = await signManifest(env, url.origin, await obj.json());
  return json(200, manifest);
}

async function file(env, url) {
  const key = url.pathname.slice(3).split("/").map(decodeURIComponent).join("/");
  const exp = Number(url.searchParams.get("e"));
  const sig = url.searchParams.get("s") ?? "";
  if (!key.startsWith("builds/") || !Number.isFinite(exp) || !sig) return json(404, { error: "Not found." });
  if (!same(sig, await hmac(env.LINK_KEY, `${key}\n${exp}`))) return json(403, { error: "This download link isn't valid." });
  if (exp < Date.now() / 1000) return json(410, { error: "This download link has expired. Check for updates again." });

  const obj = await env.BUILDS.get(key);
  if (!obj) return json(404, { error: "That build has been removed. Check for updates again." });
  const name = key.split("/").pop();
  return new Response(obj.body, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(obj.size),
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      ...cors,
    },
  });
}

/** Keeps the newest KEEP_BUILDS versions under builds/. */
async function prune(env) {
  const versions = new Map();
  let cursor;
  do {
    const page = await env.BUILDS.list({ prefix: "builds/", cursor });
    for (const o of page.objects) {
      const v = o.key.split("/")[1];
      const seen = versions.get(v) ?? { keys: [], at: 0 };
      seen.keys.push(o.key);
      seen.at = Math.max(seen.at, o.uploaded.getTime());
      versions.set(v, seen);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const old = [...versions.values()].sort((a, b) => b.at - a.at).slice(KEEP_BUILDS);
  for (const v of old) await env.BUILDS.delete(v.keys);
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return json(405, { error: "Only GET." });
    if (!env.LINK_KEY) return json(503, { error: "Downloads aren't set up yet (LINK_KEY)." });
    const url = new URL(request.url);
    if (url.pathname === "/latest.json") return latest(request, env, url);
    if (url.pathname.startsWith("/f/")) return file(env, url);
    return json(404, { error: "Not found." });
  },
  async scheduled(_event, env) {
    await prune(env);
  },
};
