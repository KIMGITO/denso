#!/bin/bash
# Read-only check of the LIVE (or SUPABASE_TARGET=test) database's access rules (supabase/tests/permissions/grants_check.sql).
# Needs the Supabase CLI linked to the project (supabase link). Changes nothing.
# Exit 0 = no problems; 1 = problems listed; 2 = could not run.
#   bash scripts/check-live-grants.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
cd "$HERE"
# The CLI's linked project must be the one named (SUPABASE_TARGET=live by default, or test).
TARGET=${SUPABASE_TARGET:-live}
case "$TARGET" in
  live) WANT=orhryivuocsjxkwbhfni ;;
  test) WANT=alydvbkyxylthxmwsibe ;;
  *) echo "STOPPED: SUPABASE_TARGET must be live or test."; exit 2 ;;
esac
LINKED=$(cat supabase/.temp/project-ref 2>/dev/null)
if [ "$LINKED" != "$WANT" ]; then
  echo "STOPPED: this folder is linked to '${LINKED:-nothing}', not the $TARGET project ($WANT)."
  echo "Log in to that account and link it: npx supabase login, then npx supabase link --project-ref $WANT"
  exit 2
fi
SQL=$(grep -v '^\s*--' "$HERE/supabase/tests/permissions/grants_check.sql" | tr '\n' ' ')
OUT=$(cd "$HERE" && supabase db query --linked -o json "$SQL" 2>&1) || { echo "Could not query the live database:"; echo "$OUT" | tail -5; exit 2; }
PROBLEMS=$(printf '%s' "$OUT" | node -e '
let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
  const j = JSON.parse(s.slice(s.search(/[[{]/)));
  for (const r of (Array.isArray(j) ? j : j.rows) || []) console.log(r.problem);
});') || { echo "Could not read the result."; exit 2; }
if [ -z "$PROBLEMS" ]; then echo "Live access rules: no problems."; exit 0; fi
echo "Live access rules: $(printf '%s\n' "$PROBLEMS" | wc -l) problem(s):"
printf '%s\n' "$PROBLEMS"
exit 1
