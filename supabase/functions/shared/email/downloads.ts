// The app installers invitations link to: the newest release's Android (.apk), Windows (.exe)
// and Linux (.AppImage) files, read from the release's latest.json (scripts/update-manifest.mjs).
// Links set in Console -> Email win; if latest.json can't be read, the Releases page is used.
import type { Downloads, Platform } from "./types.ts";

const MANIFEST_URL = Deno.env.get("APP_MANIFEST_URL") ||
  "https://raw.githubusercontent.com/KIMGITO/kaykays-releases/update-manifest/latest.json";
const RELEASES_PAGE = Deno.env.get("APP_DOWNLOAD_URL") || "https://github.com/KIMGITO/kaykays-releases/releases/latest";
const FETCH_TIMEOUT_MS = 4000;
/** Ten minutes. */
const CACHE_MS = 600_000;

interface Manifest {
  platforms?: Record<string, { url?: string }>;
  android?: { url?: string };
}

let cached: { at: number; value: Omit<Downloads, "page"> } | null = null;

async function fromManifest(): Promise<Omit<Downloads, "page">> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const empty = { android: "", windows: "", linux: "" };
  try {
    const res = await fetch(MANIFEST_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return empty;
    const m = (await res.json()) as Manifest;
    const msi = m.platforms?.["windows-x86_64"]?.url ?? "";
    const value = {
      android: m.android?.url ?? "",
      // The release has the plain .exe next to the .msi installer (release-and-deploy.yml).
      windows: msi.endsWith("-windows-x64-setup.msi") ? msi.replace("-windows-x64-setup.msi", "-windows-x64.exe") : msi,
      linux: m.platforms?.["linux-x86_64"]?.url ?? "",
    };
    cached = { at: Date.now(), value };
    return value;
  } catch {
    return empty;
  }
}

export async function resolveDownloads(own?: Platform["downloads"]): Promise<Downloads> {
  const latest = await fromManifest();
  return {
    android: own?.android || latest.android || RELEASES_PAGE,
    windows: own?.windows || latest.windows || RELEASES_PAGE,
    linux: own?.linux || latest.linux || RELEASES_PAGE,
    page: RELEASES_PAGE,
  };
}
