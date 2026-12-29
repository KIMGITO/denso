// supabase/functions/platform-pay/returnAddress.ts
// Where Paystack sends the person back: after paying (callback_url) and after pressing Cancel on
// its page (metadata.cancel_action).
//   web      the same address they left, on the same site only
//   android  <app_url>/pay-return, which opens the phone app
//   desktop  <app_url>/pay-return, which says to go back to Denso POS
// pay_back only says how they left the page. Paid or not is always asked from Paystack.

// http or https only. Matches "https:"; rejects "javascript:" and "tauri:".
// https://regex101.com/?regex=%5Ehttps%3F%3A%24&testString=https%3A
const WEB_PROTOCOL = /^https?:$/;
const APPS: ReadonlyArray<unknown> = ["android", "desktop"];

export interface ReturnAddresses {
  callback?: string;
  cancel?: string;
}

function webUrl(value: unknown): URL | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return WEB_PROTOCOL.test(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

function both(url: URL): ReturnAddresses {
  url.hash = "";
  url.searchParams.set("pay_back", "done");
  const callback = url.toString();
  url.searchParams.set("pay_back", "cancelled");
  return { callback, cancel: url.toString() };
}

export function returnAddresses(a: { place: unknown; origin: string | null; returnUrl: unknown; appUrl: string | null }): ReturnAddresses {
  if (APPS.includes(a.place)) {
    const page = webUrl(a.appUrl);
    if (!page) return {};
    page.pathname = "/pay-return";
    page.search = "";
    page.searchParams.set("to", String(a.place));
    return both(page);
  }
  const url = webUrl(a.returnUrl);
  if (!url || url.origin !== a.origin) return {};
  // An app from before 2026-12-13 sends no place and can't read pay_back.
  return a.place === "web" ? both(url) : { callback: url.toString() };
}
