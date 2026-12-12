import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { generateKeyPairSync, createSign } from "node:crypto";
import { mapSesEvent, snsVerified, stringToSign, trustedCertUrl, trustedSubscribeUrl, type SnsMessage } from "./sns.ts";

Deno.test("only SNS certificate addresses are trusted", () => {
  assertEquals(trustedCertUrl("https://sns.eu-west-1.amazonaws.com/SimpleNotificationService-abc.pem"), true);
  assertEquals(trustedCertUrl("https://sns.eu-west-1.amazonaws.com.evil.com/x.pem"), false);
  assertEquals(trustedCertUrl("http://sns.eu-west-1.amazonaws.com/x.pem"), false);
  assertEquals(trustedCertUrl("https://evil.com/sns.eu-west-1.amazonaws.com/x.pem"), false);
  assertEquals(trustedSubscribeUrl("https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription"), true);
  assertEquals(trustedSubscribeUrl("https://evil.com/?Action=ConfirmSubscription"), false);
});

Deno.test("signature: good passes, changed message fails", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const m: SnsMessage = { Type: "Notification", Message: "{}", MessageId: "1", Timestamp: "t", TopicArn: "arn",
    SignatureVersion: "2", SigningCertURL: "https://sns.eu-west-1.amazonaws.com/x.pem", Signature: "" };
  const s = createSign("RSA-SHA256"); s.update(stringToSign(m)!, "utf8");
  m.Signature = s.sign(privateKey, "base64");
  const pem = publicKey.export({ type: "spki", format: "pem" }) as string;
  assertEquals(await snsVerified(m, () => Promise.resolve(pem)), true);
  assertEquals(await snsVerified({ ...m, Message: "{\"x\":1}" }, () => Promise.resolve(pem)), false);
  assertEquals(await snsVerified({ ...m, SigningCertURL: "https://evil.com/x.pem" }, () => Promise.resolve(pem)), false);
});

Deno.test("SES events become the app's events", () => {
  const mail = { messageId: "m1" };
  assertEquals(mapSesEvent({ eventType: "Delivery", mail })?.event, "email.delivered");
  assertEquals(mapSesEvent({ eventType: "Complaint", mail })?.event, "email.complained");
  assertEquals(mapSesEvent({ eventType: "Bounce", mail, bounce: { bounceType: "Permanent" } })?.event, "email.bounced");
  assertEquals(mapSesEvent({ eventType: "Bounce", mail, bounce: { bounceType: "Transient" } })?.event, "email.delivery_delayed");
  assertEquals(mapSesEvent({ eventType: "Send", mail }), null);
  assertEquals(mapSesEvent({ eventType: "Delivery" }), null);
});
