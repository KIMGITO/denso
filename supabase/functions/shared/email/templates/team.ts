// Invitations and team changes (platform look, naming the business). An invitation says who
// invited them, to what, as what, until when, what joining means, and where to get the app.
import type { Block } from "../blocks.ts";
import { dateTime, day, str } from "../format.ts";
import type { Ctx, Template } from "../types.ts";

/** "ABCDEFGH" -> "ABCD-EFGH", as the app shows business codes. */
const HALF = 4;
const CODE_LENGTH = 8;
export function showCode(code: string): string {
  return code.length === CODE_LENGTH ? `${code.slice(0, HALF)}-${code.slice(HALF)}` : code;
}

const code = (c: Ctx): string => showCode(str(c.p.secret?.code ?? c.p.code));

/** Android, Windows and Linux installers of the latest release. */
export function downloadBlock(c: Ctx): Block {
  const d = c.links.downloads;
  return {
    t: "links",
    title: `Get the ${c.platformName} app`,
    links: [
      { label: "Android", href: d.android, meta: "Phone or tablet (.apk)" },
      { label: "Windows", href: d.windows, meta: "Computer (.exe)" },
      { label: "Linux", href: d.linux, meta: "Computer (.AppImage)" },
    ],
  };
}

function inviteBody(c: Ctx): Block[] {
  const joining = c.p.supplier
    ? `You'll see ${c.businessName}'s orders and stock requests for **${c.p.supplier}**, and can update your prices and delivery dates.`
    : `You'll work in ${c.businessName} with what the **${str(c.p.role)}** role allows. Your manager can change that later.`;
  const account = c.p.existingAccount
    ? "You already have an account with this email: sign in, tap **Join** and enter the code. The business is added to your account."
    : "Open the app, tap **Join** and enter the code, then create your account with this email address.";
  return [
    {
      t: "facts",
      rows: [
        ["Business", c.businessName],
        ["Role", c.p.supplier ? `Supplier (${c.p.supplier})` : str(c.p.role)],
        ["Invited by", str(c.p.inviter)],
        ["Expires", dateTime(c.p.expiresAt)],
      ],
    },
    ...(c.p.message ? [{ t: "quote", text: str(c.p.message), by: str(c.p.inviter) || undefined } as Block] : []),
    { t: "code", code: code(c), caption: "Your invitation code. It works once, for this email address only." },
    { t: "p", text: account },
    { t: "p", text: joining },
    downloadBlock(c),
  ];
}

const teamVars = (c: Ctx): Record<string, string> => ({
  member_name: str(c.p.member) || "Someone",
  role: str(c.p.role),
});

export const TEAM: Readonly<Record<string, Template>> = {
  invitation: {
    text: {
      subject: "You're invited to join {{business_name}}",
      preheader: "{{inviter_name}} invited you as {{role}}. Your code: {{invitation_code}}.",
      heading: "Join {{business_name}} on {{platform_name}}",
      intro: "Hello {{first_name}},\n\n**{{inviter_name}}** invited you to join **{{business_name}}** on {{platform_name}}.",
      button: "Join in the browser",
      note: "The invitation expires on {{invitation_expiry}}. Not expecting it? Ignore this email and nothing happens.",
    },
    vars: (c) => ({
      inviter_name: str(c.p.inviter) || c.businessName,
      role: c.p.supplier ? "Supplier" : str(c.p.role),
      invitation_code: code(c),
      invitation_expiry: day(c.p.expiresAt),
    }),
    body: inviteBody,
    link: (c) => (c.links.app ? `${c.links.app}/?invite=${encodeURIComponent(str(c.p.secret?.code ?? c.p.code))}` : undefined),
    why: "You're getting this because someone at this business invited this email address.",
  },
  platform_admin_invite: {
    text: {
      subject: "{{invited_by}} invited you to be a platform admin of {{platform_name}}",
      preheader: "Accept or decline after you sign in. The invitation ends on {{expires_on}}.",
      heading: "You're invited to be a platform admin",
      intro: "Hello,\n\n**{{invited_by}}** invited you to help run {{platform_name}} as a platform admin.\n\nSign in with this email address (create the account first if you don't have one). You'll be asked to accept or decline. Nothing changes until you accept.",
      button: "Open {{platform_name}}",
      note: "The invitation expires on {{expires_on}}. Not expecting it? Ignore this email and nothing happens.",
    },
    vars: (c) => ({ invited_by: str(c.p.invitedBy) || "A platform admin", expires_on: day(c.p.expiresOn) }),
    link: (c) => c.links.app,
    why: "You're getting this because a platform admin invited this email address.",
  },
  invitation_accepted: {
    text: {
      subject: "{{member_name}} joined {{business_name}}",
      preheader: "Your invitation was accepted.",
      heading: "{{member_name}} accepted your invitation",
      intro: "Hello {{first_name}},\n\n**{{member_name}}** used your invitation and is now in {{business_name}} as **{{role}}**.",
      button: "Open Workers",
    },
    vars: teamVars,
    link: (c) => c.links.app,
    why: "You're getting this because you sent the invitation.",
  },
  invitation_revoked: {
    text: {
      subject: "Your invitation to {{business_name}} was cancelled",
      preheader: "The code no longer works.",
      heading: "Invitation cancelled",
      intro: "Hello {{first_name}},\n\n{{business_name}} cancelled your invitation, so its code no longer works. If you think this is a mistake, contact them directly.",
    },
    why: "You're getting this because this email address was invited before.",
  },
  member_joined: {
    text: {
      subject: "{{member_name}} joined {{business_name}}",
      preheader: "New team member: {{role}}.",
      heading: "New team member",
      intro: "Hello {{first_name}},\n\n**{{member_name}}** joined {{business_name}} as **{{role}}**.",
      button: "See the team",
    },
    vars: teamVars,
    link: (c) => c.links.app,
    why: "You're getting this because you manage this business's team.",
  },
  role_changed: {
    text: {
      subject: "Your role at {{business_name}} changed",
      preheader: "You're now {{new_role}}.",
      heading: "Your role changed",
      intro: "Hello {{first_name}},\n\nYour role at **{{business_name}}** changed from {{old_role}} to **{{new_role}}**. What you can see and do in the app follows the new role from your next sign-in.",
    },
    vars: (c) => ({ old_role: str(c.p.oldRole), new_role: str(c.p.newRole) }),
    body: () => [{ t: "small", text: "Didn't expect this? Ask the business's owner or manager." }],
    why: "We send this whenever your role changes, so you always know what access you have.",
  },
  member_removed: {
    text: {
      subject: "You no longer have access to {{business_name}}",
      preheader: "Your access ended.",
      heading: "Your access to {{business_name}} ended",
      intro: "Hello {{first_name}},\n\nYour access to **{{business_name}}** was removed. Your account itself still works, with any other businesses you're in.",
    },
    body: () => [{ t: "small", text: "If you think this is a mistake, contact the business's owner." }],
    why: "We send this whenever your access to a business changes.",
  },
  business_created: {
    text: {
      subject: "{{business_name}} is ready",
      preheader: "Your first steps.",
      heading: "{{business_name}} is ready",
      intro: "Hello {{first_name}},\n\nYour business is set up on {{platform_name}}. A few things make the first day easier:",
      button: "Open {{business_name}}",
    },
    body: (c) => [
      {
        t: "list",
        items: [
          { title: "Add your products and opening stock", meta: "Inventory" },
          { title: "Invite your team", meta: "Workers" },
          { title: "Choose how customers pay", meta: "Payments" },
          { title: "Add your logo and contacts for receipts", meta: "Business" },
        ],
      },
      downloadBlock(c),
    ],
    link: (c) => c.links.app,
    why: "You're getting this because you created this business.",
  },
};
