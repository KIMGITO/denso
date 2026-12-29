// src/core/native/payPage.ts
// Opens Paystack's page where the app is running, and brings the person back when it is settled.
//   web      the same tab; Paystack sends it back to the address it left (platform-pay)
//   phone    a browser sheet over the app (PayPagePlugin.java), closed by comeBack()
//   computer the normal browser; comeBack() brings the Denso POS window to the front
import { registerPlugin } from '@capacitor/core';
import { payPlace } from '../../utils/payReturn';

interface PayPagePlugin {
  open(options: { url: string }): Promise<void>;
  close(): Promise<void>;
}
/** android/app/src/main/java/com/kaykays/app/PayPagePlugin.java */
const PayPage = registerPlugin<PayPagePlugin>('PayPage');

type Invoke = (cmd: string, args?: unknown) => Promise<unknown>;
const invoke = (cmd: string, args?: unknown): Promise<unknown> =>
  (window as unknown as { __TAURI__: { core: { invoke: Invoke } } }).__TAURI__.core.invoke(cmd, args);

/** Rejects when the page could not be opened; the checkout then offers the link. */
export async function openPayPage(url: string): Promise<void> {
  const place = payPlace();
  if (place === 'desktop') await invoke('open_url', { url });
  else if (place === 'android') await PayPage.open({ url });
  else window.location.assign(url);
}

/** The payment is settled: back to Denso POS. On the web the person is already here. */
export function comeBack(): void {
  const place = payPlace();
  if (place === 'desktop') invoke('focus_window').catch(() => {});
  else if (place === 'android') PayPage.close().catch(() => {});
}
