#!/usr/bin/env node
// scripts/ci-stage.mjs
// Hands the installers from the build jobs to the release job through Cloudflare R2 (bucket
// denso-ci) instead of GitHub artifacts. The repo is private, and private repos on the free
// plan get 500 MB of artifact storage: one run's installers (~200 MB) times a test and a live
// build filled it and blocked releases (2026-11-15). R2 gives 10 GB free. CI only.
//
//   node scripts/ci-stage.mjs put  <group> <dir>    upload every file in dir
//   node scripts/ci-stage.mjs get  <dir> <group>... download the groups' files into dir
//   node scripts/ci-stage.mjs drop <group>...       delete them (the release job, at the end)
//
// Objects live under <run id>/<group>/, with <group>.list naming the files.
// Needs CLOUDFLARE_API_TOKEN (with R2 edit) and CLOUDFLARE_ACCOUNT_ID.

import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

const BUCKET = process.env.CI_STAGE_BUCKET || "denso-ci";
// Run id only: a re-run of failed jobs must still find what the first attempt staged.
const RUN = process.env.GITHUB_RUN_ID || "local";
const ATTEMPTS = 3;

function wrangler(...args) {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const r = spawnSync("npx", ["--yes", "wrangler@4.156.0", ...args], {
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    if (r.status === 0) return;
    console.warn(`wrangler ${args.slice(0, 3).join(" ")} failed (attempt ${attempt} of ${ATTEMPTS})`);
  }
  throw new Error(`wrangler ${args.join(" ")} failed`);
}

const key = (...parts) => `${BUCKET}/${RUN}/${parts.join("/")}`;

function put(group, dir) {
  const files = readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile());
  if (files.length === 0) throw new Error(`${dir} is empty`);
  // The bucket is created on first use; "already exists" is fine.
  spawnSync("npx", ["--yes", "wrangler@4.156.0", "r2", "bucket", "create", BUCKET], { stdio: "ignore", shell: process.platform === "win32" });
  for (const f of files) wrangler("r2", "object", "put", key(group, f), "--file", join(dir, f), "--remote");
  const list = join(tmpdir(), `${group}.list`);
  writeFileSync(list, files.join("\n") + "\n");
  wrangler("r2", "object", "put", key(`${group}.list`), "--file", list, "--remote");
  console.log(`${group}: ${files.length} files staged`);
}

function get(dir, groups) {
  mkdirSync(dir, { recursive: true });
  for (const group of groups) {
    const list = join(tmpdir(), `${group}.list`);
    wrangler("r2", "object", "get", key(`${group}.list`), "--file", list, "--remote");
    const files = readFileSync(list, "utf8").split("\n").filter(Boolean);
    for (const f of files) wrangler("r2", "object", "get", key(group, f), "--file", join(dir, f), "--remote");
    console.log(`${group}: ${files.length} files`);
  }
}

function drop(groups) {
  for (const group of groups) {
    const list = join(tmpdir(), `${group}.list`);
    try {
      wrangler("r2", "object", "get", key(`${group}.list`), "--file", list, "--remote");
    } catch {
      continue; // nothing staged for it
    }
    for (const f of readFileSync(list, "utf8").split("\n").filter(Boolean)) {
      spawnSync("npx", ["--yes", "wrangler@4.156.0", "r2", "object", "delete", key(group, f), "--remote"], { stdio: "inherit" });
    }
    spawnSync("npx", ["--yes", "wrangler@4.156.0", "r2", "object", "delete", key(`${group}.list`), "--remote"], { stdio: "inherit" });
  }
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "put" && rest.length === 2) put(rest[0], rest[1]);
else if (cmd === "get" && rest.length >= 2) get(rest[0], rest.slice(1));
else if (cmd === "drop" && rest.length >= 1) drop(rest);
else {
  console.error("Usage: ci-stage.mjs put <group> <dir> | get <dir> <group>... | drop <group>...");
  process.exit(1);
}
