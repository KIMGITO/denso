#!/usr/bin/env bash
# One command to send your work to TEST: npm run ship
#
#   1. Commits everything that changed (asks for the message).
#   2. Merges your branch into "test" and pushes it. GitHub Actions then does the rest, in order:
#      checks and builds, the test database's migrations and every edge function on the test
#      project (destructive migrations refused), the private Denso POS Test release, and the test
#      web app and website. Telegram says when it's done.
#
# It never sends anything to live. Once you've tried it in Denso POS Test: npm run promote, which
# moves main to exactly the tested commit (docs/RELEASE_PIPELINE.md).
#
# Takes no options on purpose: no --reset, no --include-all, nothing destructive. Do those by
# hand, after a backup.
set -uo pipefail
cd "$(dirname "$0")/.."

stop() { echo; echo "STOPPED: $1"; exit 1; }
ask()  { local a; read -r -p "$1 " a; echo "${a:-$2}"; }   # ask "question" default
yes_no() { local a; a=$(ask "$1" "$2"); [[ "$a" =~ ^[Yy] ]]; }

[ $# -eq 0 ] || stop "ship takes no options (got: $*). Destructive or special pushes are done by hand."

SRC=$(git branch --show-current); HOME_BRANCH=$SRC
[ -n "$SRC" ] || stop "you're not on a branch (detached HEAD). Run: git checkout main"
git fetch -q origin || stop "couldn't reach GitHub."

# ---------- 1. Commit ----------
echo "== Changes on $SRC"
if [ -n "$(git status --porcelain)" ]; then
  git status --short
  echo
  echo "Message starts with what it is:  feat: new feature   fix: a fix   wip/docs/chore: no new version"
  while :; do
    MSG=$(ask "Commit message (empty = cancel):" "")
    [ -n "$MSG" ] || stop "no message, nothing committed."
    # The same reading the release uses: a message it can't read means no new version, so
    # promote would put nothing live (the 2026-12-04 "fix ' - ...'" commit, no colon).
    BUMP=$(node -e 'import("./scripts/release-version.mjs").then(m => { const c = m.classifyCommit(process.argv[1]); console.log(c.type ? c.bump : "unknown"); })' "$MSG")
    if [ "$BUMP" = unknown ]; then
      echo "  That message has no type, so it would make no new version and nothing would go live."
      echo "  Start it like:  fix: website menu links    or    feat: new report"
      continue
    fi
    if [ "$BUMP" = none ] && ! yes_no "  '${MSG%%:*}' makes no new version (nothing goes live when promoted). Use it anyway? [y/N]" n; then
      continue
    fi
    break
  done
  git add -A && git commit -q -m "$MSG" || stop "the commit failed."
  echo "Committed: $(git log -1 --format='%h %s')"
else
  echo "Nothing new to commit."
fi

# ---------- helpers ----------
# Merges $SRC into branch $1 and pushes it. Returns non-zero if it stopped.
ship_code() {
  local branch=$1
  echo; echo "== Code -> $branch"
  if [ "$SRC" = "$branch" ]; then
    git push origin "$branch" || { echo "Push refused. Someone else pushed; run: git pull --rebase origin $branch"; return 1; }
  else
    git checkout -q "$branch" || return 1
    if ! git pull -q --ff-only origin "$branch"; then
      git checkout -q "$HOME_BRANCH"; echo "Your local $branch and GitHub's have split. Sort it out by hand."; return 1
    fi
    if ! git merge -q --no-edit "$SRC"; then
      git merge --abort; git checkout -q "$HOME_BRANCH"
      echo "$SRC doesn't merge cleanly into $branch. Merge by hand: git checkout $branch && git merge $SRC"; return 1
    fi
    git push -q origin "$branch" || { git checkout -q "$HOME_BRANCH"; echo "Push refused."; return 1; }
    git checkout -q "$HOME_BRANCH"
  fi
  echo "Pushed to $branch. GitHub Actions is building it now, then updates the test database"
  echo "and edge functions (Actions tab, and Telegram)."
}

# ---------- 2. Test ----------
ship_code test || stop "code not pushed to test."
echo
echo "Done: sent to TEST. Try it in Denso POS Test once the build finishes (Telegram tells you)."
echo "When it's good: npm run promote"
