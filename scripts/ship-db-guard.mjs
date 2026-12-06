#!/usr/bin/env node
// Refuses destructive migrations in automatic pushes (CI's scripts/db-push.sh run). Changes nothing.
//
//   node scripts/ship-db-guard.mjs <migration file>...
//
// Stricter than check-migrations.mjs: a "-- destructive-ok" line does NOT let a file through.
// Destructive changes are done by hand, after a backup (bash scripts/db-push.sh, outside CI).
// Exit 0 = safe; 1 = something destructive (listed).
import { readFileSync } from 'node:fs';
import { DESTRUCTIVE, SHIP_ONLY, findDestructive } from './lib/destructive-sql.mjs';

// The test project holds only made-up data (owner, 2026-12-06), so a destructive migration may
// be applied there by CI. Live is never skipped: SUPABASE_TARGET must be exactly "test".
if (process.env.SUPABASE_TARGET === 'test') {
  console.log('Test project: destructive migrations are allowed here (made-up data only). Live stays strict.');
  process.exit(0);
}

// Reviewed one by one and approved by the owner for CI (2026-12-06: live holds seed data only).
// Add a file here only with the owner's say-so; everything else stays blocked.
const APPROVED = new Set([
  '20261229002_order_codes.sql', // renames order_number -> order_seq, adds a text order_number
  '20261230003_realtime_users_off.sql', // removes users from the Realtime publication only
]);

let bad = 0;
for (const f of process.argv.slice(2)) {
  if (APPROVED.has(f.split('/').pop())) { console.log(`APPROVED ${f} (owner-approved, see ship-db-guard.mjs)`); continue; }
  for (const what of findDestructive(readFileSync(f, 'utf8'), [...DESTRUCTIVE, ...SHIP_ONLY])) {
    console.log(`BLOCKED  ${f}: ${what}`);
    bad++;
  }
}
process.exit(bad ? 1 : 0);
