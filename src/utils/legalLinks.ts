// The public legal pages, on the platform address (built by website/src/legalPages.ts from
// TERMS.md, PRIVACY.md and LICENSE). One list, so every screen links the same addresses.
import { PLATFORM_DOMAIN } from './tenantHost';

export const LEGAL_LINKS = {
  terms: { label: 'Terms of Use', url: `https://${PLATFORM_DOMAIN}/terms` },
  privacy: { label: 'Privacy Policy', url: `https://${PLATFORM_DOMAIN}/privacy` },
  license: { label: 'License Agreement', url: `https://${PLATFORM_DOMAIN}/license` },
} as const;

/** Who makes the app, for About and the legal pages. */
export const DEVELOPER = {
  name: 'Dennis Kimanthi Gitonga',
  company: 'Codensons',
  email: 'kimanthidennis02@gmail.com',
  phone: '+254 743 952 173',
} as const;
