// Amazon SES sending domains: a business's own domain for its emails, the SES side of emailDomain.ts.
// The domain name is the id (stored in business_email_domains.resend_id until that column is renamed).
// Verified = Easy DKIM succeeded (that is what lets SES send as the domain and aligns DMARC); the
// custom MAIL FROM (bounce.<domain>) is shown as records too and tracked, but does not hold it back.
import {
  CreateEmailIdentityCommand, DeleteEmailIdentityCommand, GetEmailIdentityCommand,
  PutEmailIdentityConfigurationSetAttributesCommand, PutEmailIdentityMailFromAttributesCommand, SESv2Client,
} from "npm:@aws-sdk/client-sesv2@3";
import type { ResendDomain, ResendRecord } from "./shared.ts";

const REGION = Deno.env.get("AWS_REGION") || "eu-west-1";
export const MAIL_FROM_LABEL = "bounce";

export const sesConfigured = () => !!(Deno.env.get("AWS_ACCESS_KEY_ID") && Deno.env.get("AWS_SECRET_ACCESS_KEY"));

let client: SESv2Client | null = null;
const ses = () => client ??= new SESv2Client({
  region: REGION,
  credentials: { accessKeyId: Deno.env.get("AWS_ACCESS_KEY_ID") ?? "", secretAccessKey: Deno.env.get("AWS_SECRET_ACCESS_KEY") ?? "" },
});

/** SES's DKIM and MAIL FROM state as one domain status the app already knows. */
export function sesStatus(dkim: string | undefined): string {
  switch (dkim) {
    case "SUCCESS": return "verified";
    case "FAILED": return "failed";
    case "TEMPORARY_FAILURE": return "temporary_failure";
    default: return "pending";
  }
}

/** The DNS records a business adds: 3 DKIM CNAMEs, then MAIL FROM MX and SPF. */
export function sesRecords(tokens: string[], dkim: string | undefined, mailFrom: string | undefined): ResendRecord[] {
  const dkimStatus = sesStatus(dkim);
  const mfStatus = mailFrom === "SUCCESS" ? "verified" : mailFrom === "FAILED" ? "failed" : "pending";
  return [
    ...tokens.map((t): ResendRecord => ({ record: "DKIM", type: "CNAME", name: `${t}._domainkey`, value: `${t}.dkim.amazonses.com`, status: dkimStatus })),
    { record: "SPF", type: "MX", name: MAIL_FROM_LABEL, value: `feedback-smtp.${REGION}.amazonses.com`, priority: 10, status: mfStatus },
    { record: "SPF", type: "TXT", name: MAIL_FROM_LABEL, value: "v=spf1 include:amazonses.com ~all", status: mfStatus },
  ];
}

async function read(domain: string): Promise<ResendDomain> {
  const out = await ses().send(new GetEmailIdentityCommand({ EmailIdentity: domain }));
  return {
    id: domain,
    status: sesStatus(out.DkimAttributes?.Status),
    records: sesRecords(out.DkimAttributes?.Tokens ?? [], out.DkimAttributes?.Status, out.MailFromAttributes?.MailFromDomainStatus),
  };
}

export const getDomain = (id: string) => read(id);

export async function createDomain(domain: string): Promise<ResendDomain> {
  try {
    await ses().send(new CreateEmailIdentityCommand({
      EmailIdentity: domain,
      DkimSigningAttributes: { NextSigningKeyLength: "RSA_2048_BIT" },
      ...(Deno.env.get("SES_CONFIGURATION_SET") ? { ConfigurationSetName: Deno.env.get("SES_CONFIGURATION_SET") } : {}),
    }));
  } catch (err) {
    if ((err as Error).name !== "AlreadyExistsException") throw err;
  }
  await ses().send(new PutEmailIdentityMailFromAttributesCommand({
    EmailIdentity: domain, MailFromDomain: `${MAIL_FROM_LABEL}.${domain}`, BehaviorOnMxFailure: "USE_DEFAULT_VALUE",
  }));
  return read(domain);
}

/** SES re-checks DNS by itself (every few minutes at first), so asking again just reads the state. */
export async function verifyDomain(_id: string): Promise<void> {}

export async function deleteDomain(id: string | null | undefined): Promise<void> {
  if (!id || !sesConfigured()) return;
  await ses().send(new DeleteEmailIdentityCommand({ EmailIdentity: id })).catch((err) => {
    if ((err as Error).name !== "NotFoundException") console.error("[website-domain] ses delete", id, (err as Error).message);
  });
}

/** Points a domain at a business's own configuration set (reports + pause for that business alone). */
export async function useConfigurationSet(domain: string, set: string): Promise<void> {
  await ses().send(new PutEmailIdentityConfigurationSetAttributesCommand({ EmailIdentity: domain, ConfigurationSetName: set }));
}
