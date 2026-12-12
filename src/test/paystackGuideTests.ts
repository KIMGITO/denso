// Settings → Paystack: what a wrong key is told, and the "Payment updates" line.
import { keyProblem, webhookLine } from "../features/settings/payments/paystackGuide";

const name = "Paystack set-up guide: keys and payment updates";
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

try {
  eq(keyProblem("pk_live_x", false), "That is the public key. Copy the Live Secret Key, which starts with sk_live_.", "public key");
  eq(keyProblem("sk_test_x", false), "That is a test key. Switch Paystack to Live, then copy the Live Secret Key.", "test key on live");
  eq(keyProblem("sk_live_abc", false), null, "live key on live");
  eq(keyProblem("  sk_live_abc ", false), null, "spaces around a pasted key");
  eq(keyProblem("sk_test_abc", true), null, "test key on the test system");
  eq(keyProblem("hello", false), "That isn't a Paystack secret key. It starts with sk_live_.", "anything else");
  eq(keyProblem("", false), null, "nothing typed yet");

  const ok = webhookLine({ lastWebhookAt: "2026-12-12T11:02:00Z", settledWithoutWebhook: false });
  eq([ok.tone, ok.text.startsWith("Working, last ")], ["ok", true], "updates arrive");
  eq(webhookLine({ lastWebhookAt: null, settledWithoutWebhook: false }), { tone: "wait", text: "Waiting for the first one" }, "none yet");
  eq(webhookLine({ lastWebhookAt: null, settledWithoutWebhook: true }),
    { tone: "warn", text: "Paystack isn't sending updates. Copy the address again into Live Webhook URL." }, "paid but never told");
  console.log(`✅ TEST PASSED: ${name}`);
} catch (e) {
  console.error(`❌ TEST FAILED: ${name}`);
  console.error(e);
  process.exit(1);
}
