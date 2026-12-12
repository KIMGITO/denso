// The email provider behind a business's own sending domain: Amazon SES when EMAIL_PROVIDER=ses,
// else Resend. website-domain/index.ts only talks to this file.
import * as resend from "./resend.ts";
import * as ses from "./ses.ts";
import type { Db, ResendDomain } from "./shared.ts";

const useSes = () => (Deno.env.get("EMAIL_PROVIDER") || "").toLowerCase() === "ses";

export const emailConfigured = () => useSes() ? ses.sesConfigured() : resend.resendConfigured();
export const getDomain = (id: string): Promise<ResendDomain> => useSes() ? ses.getDomain(id) : resend.getDomain(id);
export const createDomain = (name: string): Promise<ResendDomain> => useSes() ? ses.createDomain(name) : resend.createDomain(name);
export const verifyDomain = (id: string): Promise<void> => useSes() ? ses.verifyDomain(id) : resend.verifyDomain(id);
export const deleteDomain = (id: string | null | undefined): Promise<void> => useSes() ? ses.deleteDomain(id) : resend.deleteDomain(id);
export const emailRecords = resend.emailRecords;
export const storeDomain = (admin: Db, domain: ResendDomain): Promise<void> => resend.storeDomain(admin, domain);
