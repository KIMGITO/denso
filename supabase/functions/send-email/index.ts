import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { contactAllowed, enforceRateLimit, requirePermission } from "../shared/cors.ts";
import { safeEqual } from "../shared/guard.ts";
import { button, codeBox, esc, layout, p } from "../shared/emailLayout.ts";
import { sendMail } from "../shared/mailer.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

/**
 * Strips legacy prefixes like "INV-" from verification and invitation codes
 */
function cleanCodeValue(codeVal: any): string {
  if (!codeVal) return "";
  let str = String(codeVal).trim();
  if (str.toUpperCase().startsWith("INV-")) {
    str = str.slice(4);
  }
  return str.toUpperCase();
}

/**
 * Modern Responsive Branded Email Template Builder
 */
// ---------------------------------------------------------------------------
// Email templates
// ---------------------------------------------------------------------------
// The logo is drawn with HTML (a coloured square and a letter), not a picture: nothing
// to attach or download, so it shows in every mail app, even with images turned off.
const APP_DOWNLOAD_URL = Deno.env.get("APP_DOWNLOAD_URL") || "https://github.com/KIMGITO/kaykays-releases/releases/latest";
// The web app (optional): an invitation then also has a "Join in the browser" link with the code.
const WEB_APP_URL = (Deno.env.get("WEB_APP_URL") || "").replace(/\/+$/, "");

/** "ABCDEFGH" -> "ABCD-EFGH" (8-letter business codes are easier to read in two halves). */
const showCode = (code: string) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

/** The database keeps only this fingerprint of an invitation code (fn_code_hash, 20261219001). */
async function codeHash(code: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function getEmailTemplate(
  type: string,
  vars: Record<string, any>,
): { subject: string; html: string } {
  const appName = String(vars.brandName || "Denso");
  const color = /^#[0-9a-f]{3,8}$/i.test(String(vars.primaryColor || "")) ? String(vars.primaryColor) : "#f59e0b";
  const code = cleanCodeValue(vars.code || vars.token || vars.otp || vars.verificationCode);
  const name = String(vars.name || "").trim();
  const hello = name ? `Hello ${esc(name)},` : "Hello,";
  const build = (subject: string, preheader: string, heading: string, body: string) => ({
    subject,
    html: layout({ appName, color, preheader, heading, body }),
  });

  switch (type) {
    case "verification_code":
    case "signup":
      return build(
        `Your ${appName} code: ${code}`,
        `Your code is ${code}. It works for 10 minutes.`,
        "Confirm your email",
        p(hello) + p("Enter this code in the app to finish setting up your account:") +
          codeBox(code, color) +
          p("It works for <strong>10 minutes</strong>. If you didn't ask for it, you can ignore this email."),
      );

    case "password_reset":
      return build(
        `Reset your ${appName} password`,
        `Your reset code is ${code}. It works for 10 minutes.`,
        "Reset your password",
        p(hello) + p("Enter this code in the app to choose a new password:") +
          codeBox(code, color) +
          p("It works for <strong>10 minutes</strong>. If you didn't ask to reset your password, ignore this email; your password stays the same."),
      );

    case "invitation": {
      const business = String(vars.businessName || appName);
      const role = String(vars.role || "").trim();
      const note = String(vars.optionalMessage || "").trim();
      return build(
        `You're invited to join ${business}`,
        `Your invitation code is ${showCode(code)}.`,
        `Join ${business}`,
        p(hello) +
          p(`You've been invited to join <strong>${esc(business)}</strong> on ${esc(appName)}${role ? ` as <strong>${esc(role)}</strong>` : ""}.`) +
          (note ? `<p style="margin:0 0 12px;padding:10px 14px;background:#f8fafc;border-left:3px solid ${color};border-radius:4px;">${esc(note)}</p>` : "") +
          p("Your invitation code:") +
          codeBox(showCode(code), color) +
          p(`To join: open the ${esc(appName)} app, tap <strong>Join</strong> and enter the code. Then create your account with this email address, or sign in if you already have one. The code works once.`) +
          (WEB_APP_URL ? button(`${WEB_APP_URL}/?invite=${encodeURIComponent(code)}`, "Join in the browser", color) : "") +
          p("Don't have the app yet?") +
          button(APP_DOWNLOAD_URL, `Download ${appName}`, color) +
          p(`<span style="font-size:13px;color:#64748b;">The invitation expires in 3 days.</span>`),
      );
    }

    case "customer_message": {
      const body = esc(vars.body).replace(/\n/g, "<br>");
      const from = String(vars.businessName || appName);
      return build(`A message from ${from}`, String(vars.body || "").slice(0, 90), `A message from ${from}`, p(body));
    }

    default: {
      const message = String(vars.message || vars.body || "").trim();
      return build(
        String(vars.subject || `${appName} notification`),
        message.slice(0, 90),
        String(vars.title || "You have a new notification"),
        p(message ? esc(message).replace(/\n/g, "<br>") : `There's something new for you in ${esc(appName)}. Open the app to see it.`),
      );
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid JSON payload" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    const { to, type, businessId, purpose } = body;
    let variables: Record<string, any> = body.variables ?? {};

    // Backend callers use the service role key. App users must be active members of a business,
    // and OTP emails can only come from auth-otp, so nobody can email a code they chose themselves.
    const supabaseUrlForAuth = Deno.env.get("SUPABASE_URL") || "";
    const bearer = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    const isBackendCaller = safeEqual(bearer, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
    if (!isBackendCaller) {
      const denied = (status: number, error: string) =>
        new Response(JSON.stringify({ success: false, error }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status,
        });
      if (["verification_code", "password_reset", "welcome"].includes(type)) {
        return denied(403, "This email can't be sent from here.");
      }
      const userClient = createClient(supabaseUrlForAuth, Deno.env.get("SUPABASE_ANON_KEY") || "", {
        global: { headers: { Authorization: `Bearer ${bearer}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: { user } } = await userClient.auth.getUser();
      if (!user) return denied(401, "Your session has expired. Please log in again.");
      const { data: memberships } = await userClient
        .from("business_memberships")
        .select("id")
        .eq("user_id", user.id)
        .eq("status", "Active")
        .limit(1);
      if (!memberships?.length) return denied(403, "You don't have permission to send email.");

      const limited = await enforceRateLimit(`mail:${user.id}`, 30, 3600);
      if (limited) return limited;

      // App users can only send the two emails the app sends, and never choose the subject,
      // sender name or colours, so this can't be used to send look-alike mail to anyone.
      const admin = createClient(supabaseUrlForAuth, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const recipient = String(to || "").trim().toLowerCase();
      if (type === "invitation") {
        // Only a real, open invitation for this address, from a shop the sender belongs to.
        // The shop name and role come from the invitation, not from the request.
        const code = cleanCodeValue(variables.code).replace(/[^A-Z0-9]/g, "");
        if (!/^[A-Z0-9]{6,8}$/.test(code)) return denied(400, "The invitation code is missing.");
        const { data: invite } = await admin
          .from("invitations")
          .select("business_id, email, role, status, expires_at, businesses(name)")
          .eq("invitation_token", await codeHash(code))
          .eq("status", "Pending")
          .gt("expires_at", new Date().toISOString())
          .maybeSingle();
        if (!invite || String(invite.email || "").trim().toLowerCase() !== recipient) {
          return denied(403, "That invitation was not found.");
        }
        const isMember = await userClient
          .from("business_memberships").select("id")
          .eq("user_id", user.id).eq("business_id", invite.business_id).eq("status", "Active").limit(1);
        if (!isMember.data?.length) return denied(403, "You don't have permission to send email.");
        variables = {
          code,
          name: String(variables.name || "").slice(0, 120),
          businessName: (invite as any).businesses?.name || "",
          role: invite.role || "",
          optionalMessage: String(variables.optionalMessage || "").slice(0, 500),
        };
      } else if (type === "customer_message") {
        if (!businessId) return denied(400, "Choose a shop first.");
        const forbidden = await requirePermission(req, String(businessId), "communication.send");
        if (forbidden) return forbidden;
        const { data: shop } = await admin.from("businesses").select("name").eq("id", businessId).maybeSingle();
        variables = { body: String(variables.body || "").slice(0, 5000), businessName: shop?.name || "" };
      } else {
        return denied(403, "This email can't be sent from here.");
      }
    }

    if (!to) {
      return new Response(
        JSON.stringify({ success: false, error: "Recipient 'to' email is required" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    const cleanTo = String(to).trim().toLowerCase();

    if (businessId && !(await contactAllowed(businessId, null, cleanTo, purpose))) {
      return new Response(
        JSON.stringify({ success: false, optedOut: true }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }

    // Validate user existence and confirmation status
    if (type === "verification_code" || type === "password_reset") {
      let userExists = false;

      if (body.user || type === "password_reset") {
        userExists = true;
      } else {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
        if (supabaseUrl && serviceRoleKey) {
          const supabase = createClient(supabaseUrl, serviceRoleKey);

          // Fast direct check on the public.users table instead of listUsers()
          const { data: dbUser } = await supabase
            .from("users")
            .select("id")
            .ilike("email", cleanTo)
            .maybeSingle();

          if (dbUser) userExists = true;
        }
      }

      if (!userExists) {
        return new Response(
          JSON.stringify({ success: true, message: "User does not exist. Email aborted gracefully." }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
        );
      }
    }

    const email = getEmailTemplate(type, { ...variables, to: cleanTo });
    // The business sends its own invitations and messages; account codes come from the app.
    const fromName = String(variables.businessName || variables.brandName || "").trim() || undefined;
    const sent = await sendMail({ to: cleanTo, subject: email.subject, html: email.html, fromName, kind: type });
    if (sent.ok) {
      return new Response(
        JSON.stringify({ success: true, messageId: sent.id }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }

    // No provider configured or every provider failed
    console.error("[send-email] No email provider delivered the message:", sent.error);
    return new Response(
      JSON.stringify({ success: false, error: "Email could not be sent. Please try again later." }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 503 }
    );

  } catch (err: any) {
    console.error("[send-email] Unhandled error:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Email could not be sent. Please try again later." }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
    );
  }
});