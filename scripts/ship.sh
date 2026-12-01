#!/usr/bin/env bash
# One command to send your work out: npm run ship
#
#   1. Commits everything that changed (asks for the message).
#   2. Asks where to send it: test (default) or live.
#   3. Database first: finds the migrations that database doesn't have yet, refuses anything
#      destructive (scripts/ship-db-guard.mjs), then applies them.
#        test -> the test database from .env.test
#        live -> bash scripts/db-push.sh (its own checks, then "type yes")
#   4. Code: merges your branch into "test" or "main" and pushes it. GitHub Actions then builds
#      Denso Test (test) or releases Denso and deploys the web (main).
#   5. After test, asks whether to send the same to live (default no).
#
# Takes no options on purpose: no --reset, no --include-all, nothing destructive. Do those by
# hand, after a backup. Edge functions are not deployed; changed ones are listed with the command.
set -uo pipefail
cd "$(dirname "$0")/.."

stop() { echo; echo "STOPPED: $1"; exit 1; }
ask()  { local a; read -r -p "$1 " a; echo "${a:-$2}"; }   # ask "question" default
yes_no() { local a; a=$(ask "$1" "$2"); [[ "$a" =~ ^[Yy] ]]; }

[ $# -eq 0 ] || stop "ship takes no options (got: $*). Destructive or special pushes are done by hand."
command -v supabase >/dev/null || stop "the Supabase CLI isn't installed."

SRC=$(git branch --show-current); HOME_BRANCH=$SRC
[ -n "$SRC" ] || stop "you're not on a branch (detached HEAD). Run: git checkout main"
git fetch -q origin || stop "couldn't reach GitHub."

# ---------- 1. Commit ----------
echo "== Changes on $SRC"
if [ -n "$(git status --porcelain)" ]; then
  git status --short
  echo
  echo "Message starts with what it is:  feat: new feature   fix: a fix   wip/docs/chore: no new version"
  MSG=$(ask "Commit message (empty = cancel):" "")
  [ -n "$MSG" ] || stop "no message, nothing committed."
  git add -A && git commit -q -m "$MSG" || stop "the commit failed."
  echo "Committed: $(git log -1 --format='%h %s')"
else
  echo "Nothing new to commit."
fi

# ---------- helpers ----------
# Prints the migration files the database doesn't have yet. $1 = test | live
pending_migrations() {
  local out
  if [ "$1" = test ]; then
    out=$(supabase db push --db-url "$TEST_DB_URL" --dry-run 2>&1) || { echo "$out" | sed -E 's#postgres(ql)?://[^ ]*#<db>#g' | tail -5 >&2; return 1; }
  else
    [ "$(cat supabase/.temp/project-ref 2>/dev/null)" = orhryivuocsjxkwbhfni ] || { echo "This folder isn't linked to the live project. Run: npx supabase login, then npx supabase link --project-ref orhryivuocsjxkwbhfni" >&2; return 1; }
    out=$(supabase db push --linked --dry-run 2>&1) || { echo "$out" | tail -5 >&2; return 1; }
  fi
  grep -oE '[0-9]{11}_[a-z0-9_]+\.sql' <<<"$out" | sort -u
}

# Database changes for $1 = test | live. Returns non-zero if it stopped.
ship_db() {
  local target=$1 files
  echo; echo "== Database ($target)"
  if [ "$target" = test ]; then
    [ -f .env.test ] || { echo "No .env.test, so no test database to update."; return 1; }
    TEST_DB_URL=$(set -a; . ./.env.test; echo "${DATABASE_URL:-}")
    [ -n "$TEST_DB_URL" ] || { echo ".env.test has no DATABASE_URL."; return 1; }
    grep -q orhryivuocsjxkwbhfni <<<"$TEST_DB_URL" && { echo ".env.test points at the LIVE project. Fix it first."; return 1; }
  fi
  files=$(pending_migrations "$target") || { echo "Couldn't check the $target database."; return 1; }
  if [ -z "$files" ]; then echo "No database changes for $target."; return 0; fi
  echo "New migrations:"; sed 's/^/  /' <<<"$files"
  node scripts/ship-db-guard.mjs $(sed 's#^#supabase/migrations/#' <<<"$files") || {
    echo
    echo "Destructive changes can't go out with ship. Change the migration to add, not remove"
    echo "(expand first, contract later), or take a backup and push it by hand."
    return 1
  }
  if [ "$target" = test ]; then
    yes_no "Apply these to the TEST database? [Y/n]" y || { echo "Not applied."; return 1; }
    supabase db push --db-url "$TEST_DB_URL" 2>&1 | sed -E 's#postgres(ql)?://[^ ]*#<db>#g'
    [ "${PIPESTATUS[0]}" -eq 0 ] || { echo "The test database push failed."; return 1; }
    echo "Test database updated."
  else
    bash scripts/db-push.sh || { echo "The live database push stopped (see above)."; return 1; }
  fi
}

# Merges $SRC into branch $1 and pushes it. Returns non-zero if it stopped.
ship_code() {
  local branch=$1
  echo; echo "== Code -> $branch"
  local fns
  fns=$(git diff --name-only "origin/$branch" "$SRC" -- supabase/functions 2>/dev/null | cut -d/ -f3 | grep -v '^_' | sort -u)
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
  echo "Pushed to $branch. GitHub Actions is building it now (Actions tab, and Telegram)."
  if [ -n "$fns" ]; then
    echo "Edge functions changed (not deployed by ship):"
    for f in $fns; do echo "  npx supabase functions deploy $f"; done
  fi
}

ship_live() {
  echo; echo "!! LIVE: every shop gets this."
  [ "$(ask 'Type live to continue:' '')" = live ] || stop "not confirmed. Nothing sent to live."
  ship_db live   || stop "live database not updated, so the code wasn't pushed either."
  ship_code main || stop "live database is updated but the code push stopped. Push main by hand."
  echo; echo "Done: sent to LIVE."
}

# ---------- 2. Where ----------
echo
WHERE=$(ask "Send to test or live? [T/l]" t)
if [[ "$WHERE" =~ ^[Ll] ]]; then ship_live; exit 0; fi

ship_db test   || stop "test database not updated, so the code wasn't pushed."
ship_code test || stop "code not pushed to test."
echo; echo "Done: sent to TEST. Try it in Denso Test once the build finishes."

# ---------- 5. Then live? ----------
echo
if yes_no "Also send this to LIVE now? [y/N]" n; then
  SRC=test   # live gets exactly what test has
  ship_live
else
  echo "Not sent to live. Run npm run ship again and choose live when it's ready."
fi
