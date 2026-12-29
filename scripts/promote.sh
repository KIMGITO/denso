#!/usr/bin/env bash
# Sends what you tested in Denso POS Test to the shops: npm run promote
#
#   1. Takes the commit at the top of "test" on GitHub, and stops unless its Denso POS Test build
#      passed (GitHub Actions) and main is behind it (nothing on main that test doesn't have).
#   2. Shows what goes live and the version it goes live as (the same as the Test build's,
#      without the build number: Denso POS Test 1.13.0-154 -> Denso POS 1.13.0).
#   3. Moves main to exactly that commit (fast-forward, no new commit). GitHub Actions then, in
#      order: re-checks that the commit passed test (so main can't take anything else), builds
#      it for live, applies its migrations to the LIVE database and deploys every edge function
#      to the live project (destructive migrations refused), publishes to KIMGITO/denso-release,
#      and deploys the web. If the database step fails, nothing is published.
#
# Takes no options. See docs/RELEASE_PIPELINE.md.
set -uo pipefail
cd "$(dirname "$0")/.."

stop() { echo; echo "STOPPED: $1"; exit 1; }
ask()  { local a; read -r -p "$1 " a; echo "${a:-$2}"; }
yes_no() { local a; a=$(ask "$1" "$2"); [[ "$a" =~ ^[Yy] ]]; }

[ $# -eq 0 ] || stop "promote takes no options (got: $*)."
command -v gh >/dev/null || stop "the GitHub CLI (gh) isn't installed."
git fetch -q origin main test || stop "couldn't reach GitHub."

SHA=$(git rev-parse origin/test)
SHORT=${SHA::7}
REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner) || stop "gh couldn't read this repository."

# ---------- 1. Is it tested? ----------
echo "== Checking test commit $SHORT"
[ "$SHA" != "$(git rev-parse origin/main)" ] || stop "live already has everything on test. Nothing to promote."
git merge-base --is-ancestor origin/main origin/test \
  || stop "main has commits that test doesn't. Nothing reaches main except through test; ask for help untangling it."

RUN=$(gh api "repos/$REPO/actions/workflows/release-and-deploy.yml/runs?head_sha=$SHA&branch=test&per_page=1" \
  --jq '.workflow_runs[0] | "\(.id) \(.status) \(.conclusion)"' 2>/dev/null)
read -r RUN_ID RUN_STATUS RUN_CONCLUSION <<<"${RUN:-}"
[ -n "${RUN_ID:-}" ] || stop "$SHORT has no Denso POS Test build. Push it with npm run ship first."
[ "$RUN_STATUS" = completed ] || stop "the Denso POS Test build of $SHORT is still running ($RUN_STATUS). Wait for it, try it, then promote."
[ "$RUN_CONCLUSION" = success ] || stop "the Denso POS Test build of $SHORT ended in '$RUN_CONCLUSION'. Fix it on test first."

TEST_TAG=$(gh api "repos/$REPO/actions/runs/$RUN_ID/jobs?per_page=100" --jq '.jobs[].name' \
  | sed -nE 's/^Tag and publish test-v(.*)$/\1/p' | head -1)
LIVE_VERSION=${TEST_TAG%-*}

# ---------- 2. What goes ----------
echo
echo "== Going live"
git log --format='  %h %s' origin/main..origin/test
echo
echo "Tested as Denso POS Test ${TEST_TAG:-?}. Goes live as Denso POS ${LIVE_VERSION:-?} (if these commits call for a release)."

NEW_SQL=$(git diff --name-only origin/main "$SHA" -- supabase/migrations | sed 's#^#  #')
NEW_FNS=$(git diff --name-only origin/main "$SHA" -- supabase/functions | cut -d/ -f3 | sort -u | sed 's#^#  #')
[ -z "$NEW_SQL" ] || { echo; echo "Live database changes (applied by GitHub Actions):"; echo "$NEW_SQL"; }
[ -z "$NEW_FNS" ] || { echo; echo "Edge functions changed (deployed by GitHub Actions):"; echo "$NEW_FNS"; }

# The commits going live, read the way the live release reads them (scripts/release-version.mjs).
BUMP=$(git log --no-merges --format='%s%x1f%b%x1e' "origin/main..$SHA" | node -e '
  import("./scripts/release-version.mjs").then((m) => {
    const raw = require("fs").readFileSync(0, "utf8");
    const commits = raw.split("\x1e").map((r) => r.trim()).filter(Boolean).map((r) => { const [s, b = ""] = r.split("\x1f"); return m.classifyCommit(s, b); });
    console.log(m.highestBump(commits));
  });')
if [ "$BUMP" = none ]; then
  echo
  echo "!! None of these commits starts with feat:/fix:/perf:/refactor:, so live makes NO new version:"
  echo "   nothing is built and the websites and apps do NOT update. Ship a fix:/feat: commit first."
  yes_no "Move main anyway (no deploy)? [y/N]" n || stop "nothing would go live."
fi

echo; echo "!! LIVE: every shop gets this."
[ "$(ask 'Type live to continue:' '')" = live ] || stop "not confirmed. Nothing sent to live."

# ---------- 3. Go ----------
git push -q origin "$SHA:refs/heads/main" || stop "GitHub refused to move main. Someone pushed to it; run npm run promote again."
git fetch -q origin main
echo
echo "Done: main is now $SHORT. GitHub Actions is building Denso POS ${LIVE_VERSION:-} for live, then"
echo "updates the live database and edge functions, then publishes (Actions tab, and Telegram)."
