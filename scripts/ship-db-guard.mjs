#!/usr/bin/env node
// Refuses destructive migrations for `npm run ship` (scripts/ship.sh). Changes nothing.
//
//   node scripts/ship-db-guard.mjs <migration file>...
//
// Stricter than check-migrations.mjs: a "-- destructive-ok" line does NOT let a file through.
// Destructive changes are done by hand, after a backup (bash scripts/db-push.sh for live).
// Exit 0 = safe; 1 = something destructive (listed).
import { readFileSync } from 'node:fs';
import { DESTRUCTIVE, SHIP_ONLY, findDestructive } from './lib/destructive-sql.mjs';

let bad = 0;
for (const f of process.argv.slice(2)) {
  for (const what of findDestructive(readFileSync(f, 'utf8'), [...DESTRUCTIVE, ...SHIP_ONLY])) {
    console.log(`BLOCKED  ${f}: ${what}`);
    bad++;
  }
}
process.exit(bad ? 1 : 0);
