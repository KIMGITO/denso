// Account and security emails (platform look). Codes are never stored: send-email passes them in
// the payload for one send only. No attachments here, by policy.
import { dateTime, deviceName, str } from "../format.ts";
import type { Template } from "../types.ts";

const DEFAULT_CODE_MINUTES = "10";
const minutes = (v: unknown): string => str(v) || DEFAULT_CODE_MINUTES;

export const ACCOUNT: Readonly<Record<string, Template>> = {
  verification_code: {
    text: {
      subject: "Your {{platform_name}} code: {{code}}",
      preheader: "Enter it in the app to confirm your email. It works for {{expiry_minutes}} minutes.",
      heading: "Confirm your email",
      intro: "Hello {{first_name}},\n\nEnter this code in {{platform_name}} to finish setting up your account.",
    },
    vars: (c) => ({ code: str(c.p.code), expiry_minutes: minutes(c.p.expiryMinutes) }),
    body: (c) => [
      { t: "code", code: str(c.p.code), caption: `Works once, for ${minutes(c.p.expiryMinutes)} minutes.` },
      { t: "small", text: "If you didn't sign up, ignore this email. Nobody can use your address without this code." },
    ],
    why: "You're getting this because someone signed up with this email address.",
  },
  password_reset: {
    text: {
      subject: "Your {{platform_name}} password reset code",
      preheader: "Your code works for {{expiry_minutes}} minutes.",
      heading: "Reset your password",
      intro: "Hello {{first_name}},\n\nEnter this code in {{platform_name}} to choose a new password.",
    },
    vars: (c) => ({ code: str(c.p.code), expiry_minutes: minutes(c.p.expiryMinutes) }),
    body: (c) => [
      { t: "code", code: str(c.p.code), caption: `Works once, for ${minutes(c.p.expiryMinutes)} minutes.` },
      { t: "notice", tone: "info", text: "Didn't ask for this? Ignore this email. Your password stays the same, and the code expires on its own." },
    ],
    why: "You're getting this because a password reset was asked for on this account.",
  },
  // Shopper emails: in the shop's name only (identity "business"), never the platform's.
  shopper_code: {
    text: {
      subject: "Your {{business_name}} code: {{code}}",
      preheader: "Enter it on our website to confirm your email. It works for {{expiry_minutes}} minutes.",
      heading: "Confirm your email",
      intro: "Hello {{first_name}},\n\nEnter this code on the {{business_name}} website to finish setting up your account.",
    },
    vars: (c) => ({ code: str(c.p.code), expiry_minutes: minutes(c.p.expiryMinutes) }),
    body: (c) => [
      { t: "code", code: str(c.p.code), caption: `Works once, for ${minutes(c.p.expiryMinutes)} minutes.` },
      { t: "small", text: "If you didn't sign up, ignore this email." },
    ],
    why: "You're getting this because someone signed up with this email address.",
  },
  shopper_reset: {
    text: {
      subject: "Your {{business_name}} password reset code",
      preheader: "Your code works for {{expiry_minutes}} minutes.",
      heading: "Reset your password",
      intro: "Hello {{first_name}},\n\nEnter this code on the {{business_name}} website to choose a new password.",
    },
    vars: (c) => ({ code: str(c.p.code), expiry_minutes: minutes(c.p.expiryMinutes) }),
    body: (c) => [
      { t: "code", code: str(c.p.code), caption: `Works once, for ${minutes(c.p.expiryMinutes)} minutes.` },
      { t: "notice", tone: "info", text: "Didn't ask for this? Ignore this email. Your password stays the same." },
    ],
    why: "You're getting this because a password reset was asked for on this account.",
  },
  account_created: {
    text: {
      subject: "Your {{platform_name}} account is ready",
      preheader: "Sign in any time with {{user_email}}.",
      heading: "Your account is ready",
      intro: "Hello {{first_name}},\n\nYour email is confirmed. You sign in with **{{user_email}}** on the app, on any computer or phone.",
      button: "Open {{platform_name}}",
    },
    vars: (c) => ({ user_email: str(c.p.userEmail) }),
    body: () => [
      { t: "small", text: "One account works for every business you join. When someone invites you, use this same email to accept." },
    ],
    link: (c) => c.links.app,
    why: "You're getting this because you created an account.",
  },
  password_changed: {
    text: {
      subject: "Your {{platform_name}} password was changed",
      preheader: "Changed on {{changed_at}}.",
      heading: "Your password was changed",
      intro: "Hello {{first_name}},\n\nThe password for your {{platform_name}} account was changed on **{{changed_at}}** (Kenya time).",
    },
    vars: (c) => ({ changed_at: dateTime(c.p.at) }),
    body: () => [
      { t: "notice", tone: "warn", text: "Wasn't you? Reset your password now from the sign-in screen (Forgot password), then tell your manager or our support." },
    ],
    why: "We send this after every password change, to keep your account safe.",
  },
  email_changed: {
    text: {
      subject: "Your {{platform_name}} sign-in email was changed",
      preheader: "It's now {{new_email_masked}}.",
      heading: "Your sign-in email was changed",
      intro: "Hello {{first_name}},\n\nOn **{{changed_at}}** the email you sign in with was changed to **{{new_email_masked}}**. We're writing to this old address so you know.",
    },
    vars: (c) => ({ new_email_masked: str(c.p.newEmail), changed_at: dateTime(c.p.at) }),
    body: () => [
      { t: "notice", tone: "warn", text: "Wasn't you? Contact support straight away so we can lock the account." },
    ],
    why: "We send this to the old address whenever a sign-in email changes.",
  },
  new_device_login: {
    text: {
      subject: "New sign-in to your {{platform_name}} account",
      preheader: "{{device}}, {{login_at}}.",
      heading: "New sign-in on {{device}}",
      intro: "Hello {{first_name}},\n\nYour account was just used to sign in on a device we haven't seen before.",
    },
    vars: (c) => ({ device: deviceName(c.p.userAgent), ip_address: str(c.p.ip) || "not known", login_at: dateTime(c.p.at) }),
    body: (c) => [
      { t: "facts", rows: [["Device", deviceName(c.p.userAgent)], ["When", dateTime(c.p.at)], ["Network address", str(c.p.ip)]] },
      { t: "small", text: "If this was you, there's nothing to do." },
      { t: "notice", tone: "warn", text: "Wasn't you? Change your password now (Profile, or Forgot password on the sign-in screen)." },
    ],
    why: "We send this when your account signs in on a new device.",
  },
};
