// src/utils/payLink.ts
// A renewal email's "Pay now" button opens the app at ?pay=renewal (20261231037). Remember it
// (the sign-in screen may come first), drop it from the address, then once a business is open
// the app goes to Business & branches and the plan card opens its Pay sheet. Only the company
// owner gets the sheet; the database refuses anyone else's payment anyway.

const PAY_KEY = 'kkm_pay_renewal';
const SECTION_KEY = 'kkm_business_section';

export function capturePayLink(): void {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('pay') !== 'renewal') return;
    sessionStorage.setItem(PAY_KEY, '1');
    sessionStorage.setItem(SECTION_KEY, 'plan');
    params.delete('pay');
    const rest = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  } catch {
    /* no storage or no window: the link just opens the app */
  }
}

/** True once when a Pay now link is waiting (App moves to the plan card). */
export function payLinkWaiting(): boolean {
  try {
    return sessionStorage.getItem(PAY_KEY) === '1';
  } catch {
    return false;
  }
}

/** True once: the plan card opens its Pay sheet. */
export function consumePayLink(): boolean {
  try {
    if (sessionStorage.getItem(PAY_KEY) !== '1') return false;
    sessionStorage.removeItem(PAY_KEY);
    return true;
  } catch {
    return false;
  }
}

capturePayLink();
