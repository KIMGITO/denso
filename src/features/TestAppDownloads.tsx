// Denso Test only, in the test web app's About screen: where testers get the Test app the first
// time. The builds are private (workers/test-downloads); this asks for links with the person's
// sign-in token, and the Worker gives them only to staff of the test system. Links last 6 hours.
import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { getSupabase } from '../services/supabaseClient';
import { TEST_MANIFEST_SOURCES } from '../core/native/updateManifest';
import { Loader } from '@/src/components/shared/Loader';

interface Links {
  version: string;
  files: { label: string; url: string }[];
}

interface Manifest {
  version: string;
  platforms?: Record<string, { url?: string }>;
  android?: { url?: string };
}

/** Which installer each platform entry is, in the order shown. */
const CHOICES: { label: string; pick: (m: Manifest) => string | undefined }[] = [
  { label: 'Android (.apk)', pick: (m) => m.android?.url },
  { label: 'Windows (.msi)', pick: (m) => m.platforms?.['windows-x86_64-msi']?.url },
  { label: 'Linux (.deb)', pick: (m) => m.platforms?.['linux-x86_64-deb']?.url },
  { label: 'Linux (.AppImage)', pick: (m) => m.platforms?.['linux-x86_64-appimage']?.url },
];

async function loadLinks(): Promise<Links> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sign in to get the Denso Test app.');
  const res = await fetch(TEST_MANIFEST_SOURCES[0], { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const body = (await res.json().catch(() => ({}))) as Manifest & { error?: string };
  if (!res.ok) throw new Error(body.error || 'The download list could not be loaded.');
  const files = CHOICES.flatMap((c) => {
    const url = c.pick(body);
    return url ? [{ label: c.label, url }] : [];
  });
  return { version: body.version, files };
}

export function TestAppDownloads() {
  const [links, setLinks] = useState<Links | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const l = await loadLinks();
        if (live) setLinks(l);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => { live = false; };
  }, []);

  if (error) return <p className="px-3 py-3 text-sm text-app-text-muted">{error}</p>;
  if (!links) return <Loader label="Loading the download list…" />;
  return (
    <div className="divide-y divide-app-border">
      <p className="px-3 py-3 text-sm text-app-text-muted">
        Version {links.version}. It installs next to Denso and uses the test database only. These links work for 6 hours.
      </p>
      {links.files.map((f) => (
        <a
          key={f.label}
          href={f.url}
          className="flex min-h-12 items-center gap-2 px-3 py-3 text-sm font-semibold text-emerald-600 hover:bg-app-bg"
        >
          <Download size={15} aria-hidden="true" /> {f.label}
        </a>
      ))}
    </div>
  );
}
