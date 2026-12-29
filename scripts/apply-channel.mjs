#!/usr/bin/env node
// scripts/apply-channel.mjs
// Turns this checkout into the Denso POS Test app, which installs next to the live Denso POS on the
// same phone or PC and never replaces it. CI only (release-and-deploy.yml on the "test"
// branch), like stamp-version.mjs; the changed files are never committed.
//   node scripts/apply-channel.mjs test
//
// What changes (live value -> test value):
//   desktop  name Denso POS -> Denso POS Test, id com.isms.app -> com.isms.app.test, program denso ->
//            denso-test, its own Windows upgrade code, its own Linux files, update file from
//            the private denso-test-downloads Worker, blue "TEST" icons (src-tauri/icons-test)
//   Android  com.kaykays.app -> com.kaykays.app.test, name Denso POS Test, icons (android/test-res),
//            google-services.json gets a client for the test id
// The database the build talks to comes from the TEST_ secrets, set by the workflow.

import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Same list as TEST_MANIFEST_SOURCES in src/core/native/updateManifest.ts (a test checks).
// Private: the Worker only answers people signed in to the test system (workers/test-downloads).
export const TEST_ENDPOINTS = ["https://denso-test-downloads.kimanthidennis02.workers.dev/latest.json"];

export const TEST = {
  name: "Denso POS Test",
  desktopId: "com.isms.app.test",
  binary: "denso-test",
  androidId: "com.kaykays.app.test",
  // Fixed forever: Windows uses it to upgrade the Test app in place (never the live one).
  upgradeCode: "553043a0-d07a-4f2e-831d-1f08a701aa5b",
  oldDebPackage: "denso-test",
};

const LIVE = { desktopId: "com.isms.app", androidId: "com.kaykays.app" };

function edit(file, change) {
  const before = readFileSync(file, "utf8");
  const after = change(before);
  if (after === before) throw new Error(`${file}: nothing to change; has the live value moved?`);
  writeFileSync(file, after);
  console.log(`${file}: test`);
}

function desktop() {
  const file = "src-tauri/tauri.conf.json";
  const conf = JSON.parse(readFileSync(file, "utf8"));
  conf.productName = TEST.name;
  conf.mainBinaryName = TEST.binary;
  conf.identifier = TEST.desktopId;
  for (const w of conf.app.windows) w.title = TEST.name;
  conf.plugins.updater.endpoints = TEST_ENDPOINTS;
  conf.bundle.windows.wix.upgradeCode = TEST.upgradeCode;
  const metaFrom = `linux/${LIVE.desktopId}.metainfo.xml`;
  const metaTo = `linux/${TEST.desktopId}.metainfo.xml`;
  // The package was called denso-test before the Denso POS rename (2026-12-29): replace that one,
  // never the live app's package.
  conf.bundle.linux.deb.conflicts = [TEST.oldDebPackage];
  conf.bundle.linux.deb.replaces = [TEST.oldDebPackage];
  // Two .deb packages may not own the same file, so every path the live one installs moves.
  conf.bundle.linux.deb.files = {
    [`/usr/share/metainfo/${TEST.desktopId}.metainfo.xml`]: metaTo,
    [`/usr/share/doc/${TEST.binary}/copyright`]: "../LICENSE",
  };
  conf.bundle.linux.appimage.files = { [`/usr/share/metainfo/${TEST.desktopId}.metainfo.xml`]: metaTo };
  writeFileSync(file, JSON.stringify(conf, null, 2) + "\n");
  console.log(`${file}: test`);

  const meta = readFileSync(join("src-tauri", metaFrom), "utf8")
    .replace(`<id>${LIVE.desktopId}</id>`, `<id>${TEST.desktopId}</id>`)
    .replace("<name>Denso POS</name>", `<name>${TEST.name}</name>`)
    .replace("<launchable type=\"desktop-id\">Denso POS.desktop</launchable>", `<launchable type="desktop-id">${TEST.name}.desktop</launchable>`)
    .replace("<binary>denso</binary>", `<binary>${TEST.binary}</binary>`);
  writeFileSync(join("src-tauri", metaTo), meta);
  console.log(`src-tauri/${metaTo}: written`);

  cpSync("src-tauri/icons-test", "src-tauri/icons", { recursive: true });
  console.log("src-tauri/icons: test icons");
}

function android() {
  edit("capacitor.config.ts", (s) =>
    s.replace(`appId: '${LIVE.androidId}'`, `appId: '${TEST.androidId}'`).replace(`appName: "Denso POS"`, `appName: "${TEST.name}"`));
  // namespace stays com.kaykays.app: it is the Java package, not the installed app's id.
  edit("android/app/build.gradle", (s) => s.replace(`applicationId "${LIVE.androidId}"`, `applicationId "${TEST.androidId}"`));
  edit("android/app/src/main/res/values/strings.xml", (s) =>
    s
      .replace(/<string name="app_name">Denso POS<\/string>/, `<string name="app_name">${TEST.name}</string>`)
      .replace(/<string name="title_activity_main">Denso POS<\/string>/, `<string name="title_activity_main">${TEST.name}</string>`)
      .replaceAll(`>${LIVE.androidId}<`, `>${TEST.androidId}<`));

  const res = "android/app/src/main/res";
  for (const folder of readdirSync("android/test-res")) cpSync(join("android/test-res", folder), join(res, folder), { recursive: true });
  console.log(`${res}: test icons`);

  // Gradle refuses to build when google-services.json has no client for the app id. Firebase
  // only sends pushes to an app registered there, so until the owner adds com.kaykays.app.test
  // in Firebase the Test app builds with a copy of the live client and gets no pushes.
  const gs = "android/app/google-services.json";
  if (!existsSync(gs)) return;
  const json = JSON.parse(readFileSync(gs, "utf8"));
  const has = (id) => json.client.some((c) => c.client_info.android_client_info.package_name === id);
  if (has(TEST.androidId)) {
    console.log(`${gs}: has ${TEST.androidId}`);
    return;
  }
  const live = json.client.find((c) => c.client_info.android_client_info.package_name === LIVE.androidId);
  if (!live) throw new Error(`${gs} has no ${LIVE.androidId} client to copy.`);
  const copy = structuredClone(live);
  copy.client_info.android_client_info.package_name = TEST.androidId;
  json.client.push(copy);
  writeFileSync(gs, JSON.stringify(json, null, 2) + "\n");
  console.log(`::warning::Firebase has no ${TEST.androidId} app yet, so Denso POS Test gets no push notifications. Add it in Firebase and update GOOGLE_SERVICES_JSON (docs/TO_FINISH.md).`);
}

function main() {
  const channel = process.argv[2];
  if (channel !== "test") {
    console.error(`Usage: apply-channel.mjs test (got "${channel ?? ""}"). Live builds use the files as committed.`);
    process.exit(1);
  }
  const what = process.argv[3] ?? "all";
  if (what === "all" || what === "desktop") desktop();
  if (what === "all" || what === "android") android();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
