// supabase/functions/website-domain/index.ts
// A shop's own web addresses (module own_domain, 20261204004; several per shop since 20261226001),
// through Cloudflare for SaaS, plus its email sending domain (Resend) and the launch checks.
//   add      {businessId, hostname}  register an address; returns the DNS records the shop adds
//   check    {businessId, hostname?} ask Cloudflare whether it works yet (all of the shop's when no hostname)
//   remove   {businessId, hostname?} take one off (the only one, for older apps that don't say which)
//   launch_check {businessId}        read the live home page, robots.txt, sitemap.xml and the http
//                                    address and say what works (launch.ts; nothing is assumed)
//   indexnow {businessId}            send the sitemap's pages to IndexNow (Bing and others)
//   email_add {businessId, domain}   register the business's sending domain with Resend
//   email_check {businessId}         ask Resend to verify it now
//   email_remove {businessId}        take it off
//   receiving_check {businessId}     (own-domain email add-on) look the domain's MX up and record whether mail to it
//                                    reaches us; answers {status, mx, existing_mx}. Needs RESEND_INBOUND_MX.
//   platform_launch_check / platform_indexnow   the same two for the platform's own address
//                                    (Console > Settings > Get found); platform admins only
//   recheck_all                      every address and sending domain, oldest check first (the
//                                    nightly job website_domains_recheck; service key only)
// Who may do it and whether the plan allows it are checked by the database functions, called
// as the signed-in person. Cloudflare needs CF_SAAS_ZONE_ID and CF_SAAS_API_TOKEN (a token with
// "SSL and Certificates: Edit" on the platform zone); Resend needs RESEND_API_KEY with full
// access (a sending-only key can't manage domains). Without them nothing is registered.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { bearerToken,
  createUserClient,
  enforceRateLimit,
  errorResponse,
  handleCors,
  jsonResponse,
  verifyUserMembership,
} from "../shared/cors.ts";
import { matchesAnySecret } from "../shared/guard.ts";
import { cfConfig, createHostname, deleteHostname, domainRow, getHostname } from "./cloudflare.ts";
import { createDomain, deleteDomain, emailRecords, getDomain, resendConfigured, storeDomain, verifyDomain } from "./resend.ts";
import { indexNow, launchCheck, platformIndexNow } from "./launch.ts";
import { lookupMx, receivingHost, receivingState } from "./receiving.ts";
import {
  type AddressInfo, type Db, HTTP_BAD_GATEWAY, HTTP_BAD_REQUEST, HTTP_CONFLICT, HTTP_FORBIDDEN, HTTP_NOT_ALLOWED,
  HTTP_NOT_FOUND, HTTP_SERVER_ERROR, HTTP_UNAUTHORIZED, HTTP_UNAVAILABLE, inTurn, RECHECK_BATCH,
} from "./shared.ts";

/** Calls per person per hour. */
const RATE_LIMIT = 30;
const RATE_WINDOW_S = 3600;

interface Body {
  action?: string;
  businessId?: string;
  hostname?: string;
  domain?: string;
}

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

const adminClient = (): Db =>
  createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });

async function platformTarget(admin: Db): Promise<string | null> {
  const { data } = await admin.from("platform_settings").select("platform_domain, custom_domain_target").eq("id", true).maybeSingle();
  return data?.custom_domain_target ?? (data?.platform_domain ? `customers.${data.platform_domain}` : null);
}

interface Tally {
  checked: number;
  changed: number;
  failed: number;
}

/** One stored address or sending domain checked again; never throws (the next one still runs). */
async function recheckOne(label: string, run: () => Promise<boolean>): Promise<Tally> {
  try {
    return { checked: 1, changed: (await run()) ? 1 : 0, failed: 0 };
  } catch (err) {
    console.error("[website-domain] recheck", label, (err as Error).message);
    return { checked: 0, changed: 0, failed: 1 };
  }
}

/** The nightly check: the longest unchecked first, a batch of each kind per run. */
async function recheckAll(admin: Db): Promise<Response> {
  const target = await platformTarget(admin);
  const hosts = cfConfig()
    ? (await admin.from("website_domains").select("hostname, cf_hostname_id, status").not("cf_hostname_id", "is", null)
      .order("checked_at", { ascending: true, nullsFirst: true }).limit(RECHECK_BATCH)).data ?? []
    : [];
  const mails = resendConfigured()
    ? (await admin.from("business_email_domains").select("resend_id, status").not("resend_id", "is", null)
      .order("checked_at", { ascending: true, nullsFirst: true }).limit(RECHECK_BATCH)).data ?? []
    : [];
  const results = [
    ...(await inTurn(hosts, (d) => recheckOne(d.hostname, async () => {
      const row = domainRow(d.hostname, target, await getHostname(d.cf_hostname_id));
      const { error } = await admin.from("website_domains").update(row).eq("hostname", d.hostname).eq("cf_hostname_id", d.cf_hostname_id);
      if (error) throw new Error(error.message);
      return row.status !== d.status;
    }))),
    ...(await inTurn(mails, (d) => recheckOne(d.resend_id, async () => {
      const domain = await getDomain(d.resend_id);
      await storeDomain(admin, domain);
      return domain.status !== d.status;
    }))),
  ];
  return jsonResponse(results.reduce<Tally>((sum, r) => ({
    checked: sum.checked + r.checked, changed: sum.changed + r.changed, failed: sum.failed + r.failed,
  }), { checked: 0, changed: 0, failed: 0 }));
}

interface Ctx {
  businessId: string;
  user: Db;
  admin: Db;
  info: AddressInfo;
  hostname: string | null;
  domain: string | null;
}

async function addAddress(ctx: Ctx): Promise<Response> {
  if (!ctx.hostname) return errorResponse("hostname is required.", HTTP_BAD_REQUEST);
  const start = await ctx.user.rpc("website_domain_start", { p_business_id: ctx.businessId, p_hostname: ctx.hostname });
  if (start.error) return errorResponse(start.error.message, HTTP_BAD_REQUEST);
  const { hostname, old_cf_id: oldId, cf_id: existingId } = start.data as { hostname: string; old_cf_id: string | null; cf_id: string | null };
  await deleteHostname(oldId);
  const result = existingId ? await getHostname(existingId) : await createHostname(hostname);
  const row = { cf_hostname_id: result.id, ...domainRow(hostname, ctx.info.domain_target, result) };
  await ctx.admin.from("website_domains").update(row).eq("business_id", ctx.businessId).eq("hostname", hostname);
  return jsonResponse({ hostname, ...row });
}

async function checkAddresses(ctx: Ctx): Promise<Response> {
  let query = ctx.admin.from("website_domains").select("hostname, cf_hostname_id").eq("business_id", ctx.businessId);
  if (ctx.hostname) query = query.eq("hostname", ctx.hostname.toLowerCase());
  const { data: rows } = await query;
  if (!rows?.length) return errorResponse("This shop has no such address.", HTTP_NOT_FOUND);
  const results = await inTurn(rows, async (d) => {
    if (!d.cf_hostname_id) {
      return { hostname: d.hostname, status: "failed", last_error: "The address wasn't registered. Remove it and add it again." };
    }
    const row = domainRow(d.hostname, ctx.info.domain_target, await getHostname(d.cf_hostname_id));
    await ctx.admin.from("website_domains").update(row).eq("business_id", ctx.businessId).eq("hostname", d.hostname);
    return { hostname: d.hostname, ...row };
  });
  // Older apps read one address at the top level.
  return jsonResponse({ ...results[0], domains: results });
}

async function removeAddress(ctx: Ctx): Promise<Response> {
  const { data: cfId, error } = await ctx.user.rpc("website_domain_remove", { p_business_id: ctx.businessId, p_hostname: ctx.hostname });
  if (error) return errorResponse(error.message, HTTP_BAD_REQUEST);
  await deleteHostname(cfId as string | null);
  return jsonResponse({ ok: true });
}

async function addEmailDomain(ctx: Ctx): Promise<Response> {
  if (!ctx.domain) return errorResponse("domain is required.", HTTP_BAD_REQUEST);
  const start = await ctx.user.rpc("email_domain_start", { p_business_id: ctx.businessId, p_domain: ctx.domain });
  if (start.error) return errorResponse(start.error.message, HTTP_BAD_REQUEST);
  const { domain, resend_id: existing, old_resend_ids: old } = start.data as { domain: string; resend_id: string | null; old_resend_ids: string[] };
  await inTurn(old ?? [], deleteDomain);
  try {
    const registered = existing ? await getDomain(existing) : await createDomain(domain);
    await ctx.admin.from("business_email_domains").update({ resend_id: registered.id }).eq("business_id", ctx.businessId);
    await storeDomain(ctx.admin, registered);
    return jsonResponse({ domain, status: registered.status, records: emailRecords(registered.records) });
  } catch (err) {
    // Usually the platform's Resend plan has no domains left. Say so; mail never comes from an unverified domain.
    const message = (err as Error).message;
    await ctx.admin.from("business_email_domains").update({ status: "failed", last_error: message, checked_at: new Date().toISOString() })
      .eq("business_id", ctx.businessId);
    console.error("[website-domain] resend add", domain, message);
    return errorResponse(`Your email domain ${domain} was not accepted: ${message}. Emails keep coming from the platform's address with your shop's name.`, HTTP_BAD_GATEWAY);
  }
}

async function checkEmailDomain(ctx: Ctx): Promise<Response> {
  const { data } = await ctx.admin.from("business_email_domains").select("resend_id").eq("business_id", ctx.businessId).maybeSingle();
  if (!data?.resend_id) return errorResponse("No sending domain is registered. Add it again.", HTTP_NOT_FOUND);
  await verifyDomain(data.resend_id);
  const domain = await getDomain(data.resend_id);
  await storeDomain(ctx.admin, domain);
  return jsonResponse({ status: domain.status, records: emailRecords(domain.records) });
}

async function removeEmailDomain(ctx: Ctx): Promise<Response> {
  const { data: id, error } = await ctx.user.rpc("email_domain_remove", { p_business_id: ctx.businessId });
  if (error) return errorResponse(error.message, HTTP_BAD_REQUEST);
  await deleteDomain(id as string | null);
  return jsonResponse({ ok: true });
}

async function checkReceiving(ctx: Ctx): Promise<Response> {
  const started = await ctx.user.rpc("business_email_receiving_start", { p_business_id: ctx.businessId });
  if (started.error) return errorResponse(started.error.message, HTTP_FORBIDDEN);
  const expected = receivingHost();
  if (!expected) return errorResponse("Email on your own domain isn't switched on yet. Please contact us.", HTTP_UNAVAILABLE, "NOT_CONFIGURED");
  const domain = started.data as string;
  const { status, existing } = receivingState(await lookupMx(domain), expected);
  await ctx.admin.rpc("business_email_receiving_set", {
    p_business_id: ctx.businessId, p_status: status,
    p_error: status === "waiting" ? "The MX record for this domain doesn't point to our receiving address yet." : null,
  });
  return jsonResponse({ domain, status, mx: { host: expected, priority: 10 }, existing_mx: existing });
}

async function runLaunchCheck(ctx: Ctx): Promise<Response> {
  if (!ctx.info.home) return errorResponse("The website has no address yet. Set a website name first.", HTTP_CONFLICT);
  return jsonResponse({ home: ctx.info.home, checks: await launchCheck(ctx.info.home) });
}

async function runIndexNow(ctx: Ctx): Promise<Response> {
  if (!ctx.info.home) return errorResponse("The website has no address yet. Set a website name first.", HTTP_CONFLICT);
  const result = await indexNow(ctx.admin, ctx.businessId, ctx.info.home, ctx.info.indexnow_key);
  return result.ok ? jsonResponse(result) : errorResponse(result.detail, HTTP_BAD_GATEWAY);
}

const needsCloudflare = (run: (ctx: Ctx) => Promise<Response>) => (ctx: Ctx) =>
  cfConfig() ? run(ctx) : Promise.resolve(errorResponse("Own web addresses aren't switched on yet. Please contact us.", HTTP_UNAVAILABLE, "NOT_CONFIGURED"));
const needsResend = (run: (ctx: Ctx) => Promise<Response>) => (ctx: Ctx) =>
  resendConfigured() ? run(ctx) : Promise.resolve(errorResponse("Branded email isn't switched on yet. Please contact us.", HTTP_UNAVAILABLE, "NOT_CONFIGURED"));

/** The platform's own address: its checks and IndexNow. Only a platform admin (the database says who). */
async function platformAction(req: Request, action: string): Promise<Response> {
  const user = createUserClient(req);
  const { data: who } = await user.auth.getUser(bearerToken(req));
  if (!who?.user) return errorResponse("Sign in again.", HTTP_UNAUTHORIZED);
  const { data: isAdmin } = await user.rpc("is_platform_admin");
  if (isAdmin !== true) return errorResponse("Only a platform admin can do this.", HTTP_FORBIDDEN);
  const limited = await enforceRateLimit(`website-domain:${who.user.id}`, RATE_LIMIT, RATE_WINDOW_S);
  if (limited) return limited;
  const admin = adminClient();
  const { data: st } = await admin.from("platform_settings").select("platform_domain, indexnow_key").eq("id", true).maybeSingle();
  if (!st?.platform_domain) return errorResponse("Set the platform domain first (Settings > Name and addresses).", HTTP_CONFLICT);
  try {
    if (action === "platform_launch_check") return jsonResponse({ home: st.platform_domain, checks: await launchCheck(st.platform_domain) });
    const result = await platformIndexNow(admin, st.platform_domain, st.indexnow_key);
    return result.ok ? jsonResponse(result) : errorResponse(result.detail, HTTP_BAD_GATEWAY);
  } catch (err) {
    console.error("[website-domain]", action, (err as Error).message);
    return errorResponse("That didn't go through. Please try again.", HTTP_SERVER_ERROR);
  }
}

const ACTIONS: Record<string, (ctx: Ctx) => Promise<Response>> = {
  add: needsCloudflare(addAddress),
  check: needsCloudflare(checkAddresses),
  remove: removeAddress,
  launch_check: runLaunchCheck,
  indexnow: runIndexNow,
  email_add: needsResend(addEmailDomain),
  email_check: needsResend(checkEmailDomain),
  email_remove: removeEmailDomain,
};

// The token after "Bearer ". Matches "Bearer abc" → strips "Bearer "; leaves "abc" alone.
// https://regex101.com/?flavor=javascript&regex=%5EBearer%5Cs%2B&flags=i&testString=Bearer%20abc%0Aabc
const BEARER = /^Bearer\s+/i;

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;
  if (req.method !== "POST") return errorResponse("Use POST.", HTTP_NOT_ALLOWED);

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Invalid JSON payload", HTTP_BAD_REQUEST);
  }

  if (body?.action === "platform_launch_check" || body?.action === "platform_indexnow") return platformAction(req, body.action);
  if (body?.action === "recheck_all") {
    const bearer = (req.headers.get("Authorization") || "").replace(BEARER, "").trim();
    if (!matchesAnySecret(bearer, [Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")])) return errorResponse("Not allowed.", HTTP_UNAUTHORIZED);
    return recheckAll(adminClient());
  }
  const run = body?.action === "receiving_check" ? checkReceiving : ACTIONS[body?.action ?? ""];
  if (!run) return errorResponse("Unknown action.", HTTP_BAD_REQUEST);
  const businessId = text(body.businessId);
  if (!businessId) return errorResponse("businessId is required.", HTTP_BAD_REQUEST);

  const { userId, errorResponse: authError } = await verifyUserMembership(req, businessId);
  if (authError) return authError;
  const limited = await enforceRateLimit(`website-domain:${userId}`, RATE_LIMIT, RATE_WINDOW_S);
  if (limited) return limited;

  const user = createUserClient(req);
  // Also checks the caller is the owner or an admin of this shop (receiving_check is checked by
  // business_email_receiving_start: the add-ons and email.manage_domain).
  const info = body.action === "receiving_check"
    ? { data: {}, error: null }
    : await user.rpc("website_address_info", { p_business_id: businessId });
  if (info.error) return errorResponse(info.error.message, HTTP_FORBIDDEN);

  try {
    return await run({
      businessId, user, admin: adminClient(), info: info.data as AddressInfo,
      hostname: text(body.hostname), domain: text(body.domain),
    });
  } catch (err) {
    console.error("[website-domain]", body.action, (err as Error).message);
    return errorResponse("That didn't go through. Please check the address and try again.", HTTP_SERVER_ERROR);
  }
});
