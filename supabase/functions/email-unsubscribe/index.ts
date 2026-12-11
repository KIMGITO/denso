// The "Unsubscribe from offers" link in advert emails (and mail apps' one-click unsubscribe).
// Deploy: npx supabase functions deploy email-unsubscribe --no-verify-jwt
//   GET  ?t=<token>  a small page with a confirm button (link scanners only GET, so they can't
//                    unsubscribe anyone by opening the link)
//   POST ?t=<token>  unsubscribes: the confirm button, or the mail app's one-click request
// Order emails are not affected; customers change those on the website under Profile.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { clientIp, enforceRateLimit } from "../shared/cors.ts";
import { esc } from "../shared/email/format.ts";
import { readUnsubscribeToken } from "../shared/unsubscribeToken.ts";

const HTTP = { ok: 200, badRequest: 400, notAllowed: 405, failed: 500 } as const;
const RATE_LIMIT = 30;
const RATE_WINDOW_S = 600;

function page(title: string, body: string, status: number = HTTP.ok): Response {
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;background:#f4f5f7;font:16px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#334155}
main{max-width:28rem;margin:4rem auto;padding:2rem 1.5rem;background:#fff;border:1px solid #e2e8f0;border-radius:12px}
h1{margin:0 0 .75rem;font-size:1.25rem;color:#0f172a}button{font:inherit;font-weight:600;padding:.75rem 1.25rem;border:0;border-radius:8px;background:#0f172a;color:#fff;cursor:pointer}</style>
</head><body><main><h1>${esc(title)}</h1>${body}</main></body></html>`, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY" },
  });
}

Deno.serve(async (req) => {
  // An unknown IP skips the limit rather than sharing one bucket with every other caller.
  const ip = clientIp(req);
  const limited = ip ? await enforceRateLimit(`unsub:${ip}`, RATE_LIMIT, RATE_WINDOW_S) : null;
  if (limited) return limited;

  const token = new URL(req.url).searchParams.get("t") || "";
  const customerId = await readUnsubscribeToken(token);
  if (!customerId) {
    return page("This link doesn't work", "<p>The unsubscribe link is incomplete or changed. Please use the link in the latest email from the shop.</p>", HTTP.badRequest);
  }

  if (req.method === "GET") {
    return page("Stop offers by email?",
      `<p>You'll stop getting offers and adverts by email. Emails about your orders still come.</p>
       <form method="post"><button type="submit">Unsubscribe</button></form>`);
  }
  if (req.method !== "POST") return page("Not allowed", "<p>Please use the link in the email.</p>", HTTP.notAllowed);

  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await admin.rpc("fn_unsubscribe_promotions", { p_customer_id: customerId });
  if (error) {
    console.error("[email-unsubscribe]", error.message);
    return page("Something went wrong", "<p>We couldn't unsubscribe you just now. Please try the link again in a minute.</p>", HTTP.failed);
  }
  return page("You're unsubscribed", "<p>You won't get offers by email any more. You can turn them back on any time on the shop's website under Profile.</p>");
});
