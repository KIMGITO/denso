// src/components/legal/legalDocs.ts
// The app's legal documents, bundled at build time from the repository root so the app,
// the website and the terms gate always show the same text. No UI here.

import termsSource from '../../../TERMS.md?raw';
import privacySource from '../../../PRIVACY.md?raw';

export type LegalDocId = 'terms' | 'privacy';

export const LEGAL_SOURCES: Record<LegalDocId, string> = {
  terms: termsSource,
  privacy: privacySource,
};

const VERSION_LINE_PREFIX = 'Version ';

/** "Version 1.3, 8 December 2026", the line under each document's title. */
function versionLineOf(source: string): string {
  return source.split('\n').find((line) => line.startsWith(VERSION_LINE_PREFIX))?.trim() ?? '';
}

export const TERMS_VERSION_LINE = versionLineOf(termsSource);
export const PRIVACY_VERSION_LINE = versionLineOf(privacySource);

/**
 * The version number alone ("1.3"). The terms gate compares this, so a new version asks every
 * device to accept again, while a date-only edit does not.
 */
// Accepts "Version 1.3, 8 December 2026" and captures "1.3". Rejects "Version, 8 December".
// Tester (pre-filled): https://regex101.com/?regex=%5EVersion%20(%5B%5Cd.%5D%2B)&testString=Version%201.3%2C%208%20December%202026
export const TERMS_VERSION = TERMS_VERSION_LINE.match(/^Version ([\d.]+)/)?.[1] ?? '';

/** "Version 1.3, 8 December 2026" -> "v1.3", for the row in About. */
export function shortVersion(versionLine: string): string {
  // Matches "Version " (only at the start) and rewrites it as "v". Rejects "1.3" with no prefix.
  // Tester (pre-filled): https://regex101.com/?regex=%5EVersion%20&testString=Version%201.3
  return versionLine.replace(/^Version /, 'v');
}

export const LEGAL_TITLES: Record<LegalDocId, string> = {
  terms: 'Terms of Use',
  privacy: 'Privacy Policy',
};
