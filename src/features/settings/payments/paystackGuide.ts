// The words and checks behind Settings → Paystack (PaystackSetup.tsx), tested in
// src/test/paystackGuideTests.ts. The server checks the key again with Paystack itself.
import type { CardStatus } from '../../../services/repositories';

export const PAYSTACK_SIGN_UP = 'https://dashboard.paystack.com/#/signup';
export const PAYSTACK_KEYS_PAGE = 'https://dashboard.paystack.com/#/settings/developers';

/** What is wrong with a pasted key and what to copy instead, or null when it looks right (or is empty). */
export function keyProblem(raw: string, testSystem: boolean): string | null {
  const key = raw.trim();
  if (!key) return null;
  if (key.startsWith('pk_')) return 'That is the public key. Copy the Live Secret Key, which starts with sk_live_.';
  if (/^sk_live_[A-Za-z0-9]+$/.test(key)) return null;
  if (/^sk_test_[A-Za-z0-9]+$/.test(key)) {
    return testSystem ? null : 'That is a test key. Switch Paystack to Live, then copy the Live Secret Key.';
  }
  return "That isn't a Paystack secret key. It starts with sk_live_.";
}

/** Whether Paystack tells the app about payments: set only after an update with a good signature. */
export function webhookLine(s: Pick<CardStatus, 'lastWebhookAt' | 'settledWithoutWebhook'>): { tone: 'ok' | 'wait' | 'warn'; text: string } {
  if (s.lastWebhookAt) {
    const when = new Date(s.lastWebhookAt).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    return { tone: 'ok', text: `Working, last ${when}` };
  }
  if (s.settledWithoutWebhook) return { tone: 'warn', text: "Paystack isn't sending updates. Copy the address again into Live Webhook URL." };
  return { tone: 'wait', text: 'Waiting for the first one' };
}
