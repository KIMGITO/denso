#!/usr/bin/env bash
# Denso POS database backups, owner's side: list, look at an old copy, roll live back, restore into a new project.
# Live by default. Put --test first to work on the TEST project's backups instead:
#   scripts/db-backup.sh --test list        (settings ~/.config/kaykays-backup/env.test, bucket denso-db-backups-test)
# The backups are made by the runner repo (backup-runner/, run hourly by the Cloudflare Worker).
# The step-by-step is in docs/BACKUP_AND_RESTORE_RUNBOOK.md. Needs: age, zstd, docker, psql, aws (or docker), gh, jq.
#
#   scripts/db-backup.sh list [daily|hourly]          every backup, newest first, with size and status
#   scripts/db-backup.sh now                          take a backup right now (runs the runner workflow, waits)
#   scripts/db-backup.sh get NAME|latest [DIR]        offline copy: save the locked file to DIR (~/denso-offline/live)
#   scripts/db-backup.sh restore NAME|latest|FILE     open a copy in a private local database (live untouched);
#                                                     FILE = a .tar.zst.age saved with get
#   scripts/db-backup.sh check                        local copy's row counts = the backup's?
#   scripts/db-backup.sh psql                         SQL prompt on the local copy
#   scripts/db-backup.sh stop                         stop and delete the local copy
#   scripts/db-backup.sh restore-production NAME      ROLL LIVE BACK (needs an approved request in the console)
#   scripts/db-backup.sh restore-production --resume  carry on after it stopped halfway
#   scripts/db-backup.sh restore-project NAME --db-url URL     load into a NEW Supabase project
#   scripts/db-backup.sh files-restore --project-url URL --service-key KEY    put uploaded files back
#   scripts/db-backup.sh cron-restore --db-url URL    turn the scheduled jobs on in a restored project
#   scripts/db-backup.sh maintenance on|off           close every company for a restore (on) or open again (off)
#   scripts/db-backup.sh restore-company TENANT_ID [--apply] [TABLE...]
#                                                     bring back ONE company's records from the local copy
#                                                     (run "restore NAME" first); without --apply it only counts
#
# Settings: environment, or ~/.config/kaykays-backup/env (chmod 600):
#   R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY    R2 token, Object READ ONLY on the bucket
#   CLOUDFLARE_ACCOUNT_ID
#   AGE_KEY_FILE      path of owner.key (the private key). Fetch it from the password manager, delete after use.
#   SUPABASE_DB_URL   live admin database login (only restore-production, maintenance, cron-restore on live)
#   BACKUP_BUCKET     default denso-db-backups
#   RUNNER_REPO       default KIMGITO/denso-backup-runner

set -euo pipefail

TARGET=live
if [ "${1:-}" = --test ]; then TARGET=test; shift; fi
LIVE_REF=eotlehntswllsvzhtioy
TEST_REF=alydvbkyxylthxmwsibe

if [ "$TARGET" = test ]; then
  CONFIG_FILE="${KAYKAYS_BACKUP_CONFIG:-$HOME/.config/kaykays-backup/env.test}"
else
  CONFIG_FILE="${KAYKAYS_BACKUP_CONFIG:-$HOME/.config/kaykays-backup/env}"
fi
# A value already set in the environment wins over the file (the file may hold an empty line for it).
_env_keep=""
for _k in R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY CLOUDFLARE_ACCOUNT_ID AGE_KEY_FILE SUPABASE_DB_URL BACKUP_BUCKET RUNNER_REPO; do
  [ -n "${!_k:-}" ] && _env_keep+="$_k=$(printf '%q' "${!_k}")"$'\n'
done
# shellcheck disable=SC1090
[ -f "$CONFIG_FILE" ] && . "$CONFIG_FILE"
eval "$_env_keep"; unset _env_keep _k

# Settings for one database must never point at the other one.
if [ -n "${SUPABASE_DB_URL:-}" ]; then
  if [ "$TARGET" = test ] && [[ "$SUPABASE_DB_URL" == *"$LIVE_REF"* ]]; then
    echo "error: --test was given but SUPABASE_DB_URL is the LIVE project. Fix $CONFIG_FILE." >&2; exit 1
  fi
  if [ "$TARGET" = live ] && [[ "$SUPABASE_DB_URL" == *"$TEST_REF"* ]]; then
    echo "error: SUPABASE_DB_URL is the TEST project. Put --test first, or fix $CONFIG_FILE." >&2; exit 1
  fi
fi

BACKUP_HOME="${KAYKAYS_BACKUP_HOME:-$HOME/kaykays-backups}"
if [ "$TARGET" = test ]; then BACKUP_BUCKET="${BACKUP_BUCKET:-denso-db-backups-test}"; else BACKUP_BUCKET="${BACKUP_BUCKET:-denso-db-backups}"; fi
RUNNER_REPO="${RUNNER_REPO:-KIMGITO/denso-backup-runner}"
PG_IMAGE="${RESTORE_PG_IMAGE:-supabase/postgres:17.6.1.066}"
LOCAL_CONTAINER="denso-restore"
LOCAL_PORT=55422
LOCAL_PW=restore
STATE_FILE="$BACKUP_HOME/restore-production-$TARGET.state"

# No psql on this computer (the owner's laptop has none, 2026-12-29): use the one in a Postgres image,
# with the backup folder shared at the same path so \copy and -f files are found.
if ! command -v psql >/dev/null 2>&1 && command -v docker >/dev/null 2>&1; then
  psql() { docker run --rm -i --network host -v "$BACKUP_HOME:$BACKUP_HOME" "${PSQL_IMAGE:-postgres:17}" psql "$@"; }
fi

die() { echo "error: $*" >&2; exit 1; }
say() { echo "==> $*" >&2; }

have_r2() { [ -n "${R2_ACCESS_KEY_ID:-}" ] && [ -n "${R2_SECRET_ACCESS_KEY:-}" ] && [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ]; }

r2() {
  have_r2 || die "Set the R2 settings in $CONFIG_FILE."
  local endpoint="https://${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com"
  if command -v aws >/dev/null 2>&1; then
    AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto \
      AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required AWS_PAGER="" \
      aws --endpoint-url "$endpoint" "$@"
  else
    docker run --rm -i -e AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" -e AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
      -e AWS_DEFAULT_REGION=auto -e AWS_REQUEST_CHECKSUM_CALCULATION=when_required \
      -e AWS_RESPONSE_CHECKSUM_VALIDATION=when_required -v "$PWD:/aws" -w /aws -u "$(id -u):$(id -g)" \
      amazon/aws-cli:2.27.0 --endpoint-url "$endpoint" "$@"
  fi
}

need() { command -v "$1" >/dev/null 2>&1 || die "$1 is not installed."; }

# "NAME<TAB>TIER<TAB>SIZE_MB" for every backup, newest first.
list_names() {
  local only="${1:-}" tier
  for tier in daily hourly; do
    [ -n "$only" ] && [ "$only" != "$tier" ] && continue
    r2 s3api list-objects-v2 --bucket "$BACKUP_BUCKET" --prefix "db/$tier/" \
      --query 'Contents[?ends_with(Key, `.tar.zst.age`)].[Key,Size]' --output text 2>/dev/null \
      | grep -v '^None' | awk -v t="$tier" '{ n=$1; sub(/^.*\//, "", n); sub(/\.tar\.zst\.age$/, "", n); printf "%s\t%s\t%.1f\n", n, t, $2/1048576 }' || true
  done | sort -r
}

resolve_name() {
  local want="${1:-latest}" line
  if [ "$want" = latest ]; then line="$(list_names | head -1)"
  else line="$(list_names | awk -F'\t' -v n="$want" '$1==n' | head -1)"; fi
  [ -n "$line" ] || die "No backup called '$want'. See: scripts/db-backup.sh list"
  echo "$line"
}

cmd_list() {
  have_r2 || die "Set the R2 settings in $CONFIG_FILE."
  printf '%-44s %-8s %s\n' NAME TIER SIZE
  list_names "${1:-}" | awk -F'\t' '{ printf "%-44s %-8s %s MB\n", $1, $2, $3 }'
}

cmd_now() {
  need gh
  say "Starting a $TARGET backup (kept as a daily copy too)"
  gh workflow run backup.yml -R "$RUNNER_REPO" -f target="$TARGET" -f job=backup -f daily=true
  sleep 8
  local id
  id="$(gh run list -R "$RUNNER_REPO" --workflow backup.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
  gh run watch "$id" -R "$RUNNER_REPO" --exit-status
}

# Download, check the checksum, unlock. Prints the folder with the opened files.
open_backup() { # NAME TIER
  local name="$1" tier="$2" dir="$BACKUP_HOME/open/$1"
  need age; need zstd
  [ -n "${AGE_KEY_FILE:-}" ] && [ -f "$AGE_KEY_FILE" ] || die "Set AGE_KEY_FILE to the owner.key file (from the password manager)."
  mkdir -p "$BACKUP_HOME/dl" "$dir"
  chmod 700 "$BACKUP_HOME"   # opened backups are readable customer data
  (cd "$BACKUP_HOME/dl" \
    && r2 s3 cp --only-show-errors "s3://$BACKUP_BUCKET/db/$tier/$name.tar.zst.age" . \
    && r2 s3 cp --only-show-errors "s3://$BACKUP_BUCKET/db/$tier/$name.sha256" . \
    && sha256sum -c "$name.sha256" >&2) || die "The downloaded file does not match its checksum."
  age -d -i "$AGE_KEY_FILE" "$BACKUP_HOME/dl/$name.tar.zst.age" | zstd -d -q | tar -x -C "$dir"
  echo "$dir"
}

# The same for a file on this computer (an offline copy saved with "get"). Prints the folder.
open_backup_file() { # PATH.tar.zst.age
  local file="$1" name; name="$(basename "$file" .tar.zst.age)"
  local dir="$BACKUP_HOME/open/$name"
  need age; need zstd
  [ -n "${AGE_KEY_FILE:-}" ] && [ -f "$AGE_KEY_FILE" ] || die "Set AGE_KEY_FILE to the owner.key file."
  mkdir -p "$dir"; chmod 700 "$BACKUP_HOME"
  if [ -f "${file%.tar.zst.age}.sha256" ]; then
    (cd "$(dirname "$file")" && sha256sum -c "$name.sha256" >&2) || die "$file does not match its checksum."
  else
    say "No $name.sha256 next to the file: the checksum is not checked"
  fi
  age -d -i "$AGE_KEY_FILE" "$file" | zstd -d -q | tar -x -C "$dir"
  echo "$dir"
}

# Offline copy: save a backup, still locked, into a folder (for Google Drive or email). Nothing is opened.
cmd_get() {
  local line name tier out
  line="$(resolve_name "${1:-latest}")"; name="$(cut -f1 <<<"$line")"; tier="$(cut -f2 <<<"$line")"
  out="${2:-$HOME/denso-offline/$TARGET}"; mkdir -p "$out"
  (cd "$out" \
    && r2 s3 cp --only-show-errors "s3://$BACKUP_BUCKET/db/$tier/$name.tar.zst.age" . \
    && r2 s3 cp --only-show-errors "s3://$BACKUP_BUCKET/db/$tier/$name.sha256" . \
    && sha256sum -c "$name.sha256" >&2) || die "The downloaded file does not match its checksum."
  say "Saved $out/$name.tar.zst.age (locked; only owner.key opens it) and its .sha256."
  say "Put both on Google Drive. To use it later: scripts/db-backup.sh restore $out/$name.tar.zst.age"
}

# supabase_admin is the superuser of the local image; postgres there may not switch triggers off.
LOCAL_PSQL=(docker exec -i -e "PGPASSWORD=$LOCAL_PW" "$LOCAL_CONTAINER" psql -h 127.0.0.1 -U supabase_admin -X -q)
local_psql() { "${LOCAL_PSQL[@]}" "$@"; }

start_local() {
  need docker
  docker rm -f "$LOCAL_CONTAINER" >/dev/null 2>&1 || true
  # Fetch the image first, in the open: it is about 1.2 GB and a silent docker run looks hung.
  docker image inspect "$PG_IMAGE" >/dev/null 2>&1 || { say "Downloading the database image $PG_IMAGE (about 1.2 GB, once)"; docker pull "$PG_IMAGE" >&2; }
  docker run -d --name "$LOCAL_CONTAINER" -e POSTGRES_PASSWORD="$LOCAL_PW" -p "127.0.0.1:$LOCAL_PORT:5432" "$PG_IMAGE" \
    postgres -D /etc/postgresql -c cron.launch_active_jobs=off >/dev/null   # live's scheduled jobs must never run here
  local _
  # Ask over TCP: while the image is still setting itself up it answers on the socket only.
  # The first start sets the image up and can take 4 minutes on a laptop (2026-12-29): wait up to 10.
  for _ in $(seq 1 300); do
    docker exec "$LOCAL_CONTAINER" pg_isready -h 127.0.0.1 -U postgres -q 2>/dev/null && return 0
    [ "$(docker inspect -f '{{.State.Running}}' "$LOCAL_CONTAINER" 2>/dev/null)" = true ] || break
    sleep 2
  done
  docker logs --tail 20 "$LOCAL_CONTAINER" >&2 2>&1 || true
  die "The local database did not start (its last log lines are above)."
}

# Load an opened backup into the local database, take away anything that could reach live services.
load_local() { # DIR
  local dir="$1"
  # The image brings older, empty auth tables that would block the backup's own.
  local_psql -d postgres -c 'drop schema if exists auth cascade' -c 'drop schema if exists storage cascade' </dev/null >/dev/null 2>&1
  [ -s "$dir/roles.sql" ] && local_psql -d postgres < "$dir/roles.sql" >/dev/null 2>&1 || true
  { echo "SET session_replication_role = replica;"; cat "$dir/database.sql"; } \
    | local_psql -d postgres -v ON_ERROR_STOP=0 >/dev/null 2>"$dir/load-errors.txt" || true
  # The copy must not be able to call live: no secrets, no scheduled jobs.
  local_psql -d postgres -c "delete from vault.secrets" >/dev/null 2>&1 || true
  local_psql -d postgres -c "delete from cron.job" >/dev/null 2>&1 || true
  say "Load errors (some are normal, e.g. roles that already exist): $(grep -c '^ERROR' "$dir/load-errors.txt" || true), see $dir/load-errors.txt"
}

# Row counts: backup's list vs the database behind $1 (a psql command prefix). Prints the verdict line.
compare_counts() { # DIR  PSQL_CMD...
  local dir="$1"; shift
  local bad=0 n=0 tbl want got
  while IFS=$'\t' read -r tbl want; do
    [ -n "$tbl" ] || continue
    # load_local empties these two in the local copy on purpose, so it can never reach live.
    if [ "$1" = docker ] && { [ "$tbl" = cron.job ] || [ "$tbl" = vault.secrets ]; }; then want=0; fi
    got="$("$@" -At -c "select count(*) from \"${tbl%%.*}\".\"${tbl#*.}\"" </dev/null 2>/dev/null || echo missing)"
    n=$(( n + 1 ))
    if [ "$got" != "$want" ]; then bad=$(( bad + 1 )); echo "MISMATCH $tbl: backup $want, restored $got" >&2; fi
  done < "$dir/row-counts.tsv"
  local rows; rows="$(awk -F'\t' '{s+=$2} END {print s+0}' "$dir/row-counts.tsv")"
  local listed; listed="$(grep -c . "$dir/row-counts.tsv" || true)"
  if [ "$n" -eq 0 ] || [ "$n" -ne "$listed" ]; then echo "Check FAILED: only $n of $listed tables were compared."; return 1; fi
  if [ "$bad" -eq 0 ]; then echo "Check passed: $n tables, $rows rows, all match the backup."; return 0; fi
  echo "Check FAILED: $bad of $n tables do not match."; return 1
}

cmd_restore() {
  local line name tier dir
  if [ -f "${1:-}" ]; then
    name="$(basename "$1" .tar.zst.age)"; say "Opening $name from $1"
    dir="$(open_backup_file "$1")"
  else
    line="$(resolve_name "${1:-latest}")"; name="$(cut -f1 <<<"$line")"; tier="$(cut -f2 <<<"$line")"
    say "Opening $name"
    dir="$(open_backup "$name" "$tier")"
  fi
  echo "$name" > "$BACKUP_HOME/local-restore.txt"
  say "Starting a private local database and loading it (a few minutes)"
  start_local
  load_local "$dir"
  cmd_check
  say "Look at it with: scripts/db-backup.sh psql   (port $LOCAL_PORT, user postgres, password $LOCAL_PW)"
  say "Finish with: scripts/db-backup.sh stop, then delete $BACKUP_HOME/open and $BACKUP_HOME/dl"
}

cmd_check() {
  local name dir; name="$(cat "$BACKUP_HOME/local-restore.txt" 2>/dev/null)" || die "Nothing restored here. Run: restore NAME"
  dir="$BACKUP_HOME/open/$name"
  compare_counts "$dir" "${LOCAL_PSQL[@]}" -d postgres
}

cmd_psql() { docker exec -it -e PGPASSWORD="$LOCAL_PW" "$LOCAL_CONTAINER" psql -U postgres -d postgres "$@"; }
cmd_stop() { docker rm -f -v "$LOCAL_CONTAINER" >/dev/null 2>&1 || true; say "Local copy removed. Delete $BACKUP_HOME/open and $BACKUP_HOME/dl when done."; }

live_psql() { need psql; [ -n "${SUPABASE_DB_URL:-}" ] || die "Set SUPABASE_DB_URL (live admin login)."; psql "$SUPABASE_DB_URL" -X -q -At -v ON_ERROR_STOP=1 "$@"; }

cmd_maintenance() {
  case "${1:-}" in
    on) live_psql -c "select public.backup_maintenance_set(true)" >/dev/null; say "Maintenance ON: every company is closed (restore window)." ;;
    off) live_psql -c "select public.backup_maintenance_set(false)" >/dev/null; say "Maintenance OFF: everyone can work again." ;;
    *) die "maintenance on|off" ;;
  esac
}

# Rows of the tables live replaces: public, auth, storage (vault and migration history stay as they are).
live_tables() { awk -F'\t' '$1 ~ /^(public|auth|storage)\./ {print $1}' "$1/row-counts.tsv"; }

cmd_restore_production() {
  need psql; need docker
  local name tier dir request step
  if [ "${1:-}" = "--resume" ]; then
    [ -f "$STATE_FILE" ] || die "Nothing to resume."
    . "$STATE_FILE"
  else
    local line; line="$(resolve_name "${1:?restore-production NAME}")"; name="$(cut -f1 <<<"$line")"; tier="$(cut -f2 <<<"$line")"
    step=start
  fi
  save_state() { mkdir -p "$BACKUP_HOME"; printf 'name=%q\ntier=%q\nrequest=%q\nstep=%q\n' "$name" "$tier" "${request:-}" "$1" > "$STATE_FILE"; step="$1"; }

  if [ "$step" = start ]; then
    say "1/9 Checking there is an approved request for $name"
    request="$(live_psql -c "select public.backup_restore_begin('$name')")" || die "No open request. Request the restore in the console first."
    save_state requested
  fi
  if [ "$step" = requested ]; then
    say "2/9 Safety backup of live as it is now (kept 30 days)"
    cmd_now
    local safety; safety="$(list_names hourly | head -1 | cut -f1)"
    live_psql -c "select public.backup_pin('$safety', 30)" >/dev/null
    say "Safety backup: $safety"
    save_state safety
  fi
  dir="$BACKUP_HOME/open/$name"
  if [ "$step" = safety ]; then
    say "3/9 Maintenance mode on"; cmd_maintenance on
    save_state maintenance
  fi
  if [ "$step" = maintenance ]; then
    say "4/9 Opening and loading the backup into a local copy to check it"
    dir="$(open_backup "$name" "$tier")"; start_local; load_local "$dir"
    echo "$name" > "$BACKUP_HOME/local-restore.txt"
    compare_counts "$dir" "${LOCAL_PSQL[@]}" -d postgres \
      || { live_psql -c "select public.backup_restore_finish('$request', false, 'backup copy failed its own check')" >/dev/null; die "The backup did not load cleanly. Live is untouched. Maintenance stays on: 'maintenance off' when ready."; }
    save_state checked
  fi
  if [ "$step" = checked ]; then
    say "5/9 Comparing the backup's schema version with live"
    local mine live_mig
    mine="$(jq -r .latest_migration "$dir/manifest.json")"
    live_mig="$(live_psql -c "select max(version) from supabase_migrations.schema_migrations")"
    [ "$mine" = "$live_mig" ] || die "The backup is at migration $mine but live is at $live_mig. Restoring would put an older shape of data into a newer database. Restore into a new project instead (runbook section 8), or ask the developer."
    save_state schema_ok
  fi
  if [ "$step" = schema_ok ]; then
    say "6/9 Replacing live data in ONE transaction (all or nothing)"
    dir="${dir:-$BACKUP_HOME/open/$name}"
    local sql="$BACKUP_HOME/replace-live.sql" tables
    tables="$(live_tables "$dir" | sed 's/\([^.]*\)\.\(.*\)/"\1"."\2"/' | paste -sd, -)"
    {
      echo "BEGIN;"
      echo "SET LOCAL session_replication_role = replica;"
      echo "TRUNCATE $tables RESTART IDENTITY;"
      # Only the COPY blocks and counters of the tables above.
      awk '
        /^COPY "(public|auth|storage)"\./ { keep = 1 }
        keep { print }
        keep && /^\\\.$/ { keep = 0 }
      ' "$dir/database.sql"
      grep -E "^SELECT pg_catalog\.setval\('\"(public|auth|storage)\"" "$dir/database.sql" || true
      echo "COMMIT;"
    } > "$sql"
    live_psql -f "$sql" >/dev/null || { live_psql -c "select public.backup_restore_finish('$request', false, 'replace failed; live left as it was')" >/dev/null; die "The replace failed and was rolled back. Live is as it was. Maintenance stays on."; }
    save_state replaced
  fi
  if [ "$step" = replaced ]; then
    say "7/9 Checking live's row counts"
    dir="${dir:-$BACKUP_HOME/open/$name}"
    local bad=0 tbl want got
    while IFS=$'\t' read -r tbl want; do
      [ -n "$tbl" ] || continue
      got="$(live_psql -c "select count(*) from \"${tbl%%.*}\".\"${tbl#*.}\"" </dev/null)"
      [ "$got" = "$want" ] || { bad=$(( bad + 1 )); echo "MISMATCH $tbl: backup $want, live $got" >&2; }
    done < <(awk -F'\t' '$1 ~ /^(public|auth|storage)\./' "$dir/row-counts.tsv")
    if [ "$bad" -ne 0 ]; then
      live_psql -c "select public.backup_restore_finish('$request', false, '$bad tables do not match after the restore')" >/dev/null
      die "$bad tables do not match. Maintenance stays on. Restore the safety backup (pinned) the same way."
    fi
    save_state verified
  fi
  if [ "$step" = verified ]; then
    say "8/9 Turning the app back on"; cmd_maintenance off
    say "9/9 Recording the result"
    live_psql -c "select public.backup_restore_finish('$request', true, 'all tables match')" >/dev/null
    rm -f "$STATE_FILE"
    say "Restore finished. Now check by hand (runbook section 7, step 4)."
  fi
}

cmd_restore_project() {
  need psql; need docker
  local name="${1:?restore-project NAME --db-url URL}" url="" line tier dir; shift
  while [ $# -gt 0 ]; do case "$1" in --db-url) url="$2"; shift 2 ;; *) die "unknown option $1" ;; esac; done
  [ -n "$url" ] || die "--db-url is required (the new project's session pooler URL)."
  line="$(resolve_name "$name")"; name="$(cut -f1 <<<"$line")"; tier="$(cut -f2 <<<"$line")"
  dir="$(open_backup "$name" "$tier")"
  say "Loading roles, schema, data (a few minutes). Scheduled jobs stay off."
  [ -s "$dir/roles.sql" ] && psql "$url" -X -q < "$dir/roles.sql" >/dev/null 2>&1 || true
  { echo "SET session_replication_role = replica;"; cat "$dir/database.sql"; } | psql "$url" -X -q -v ON_ERROR_STOP=0 >/dev/null 2>"$dir/load-errors.txt" || true
  say "Load errors: $(grep -c '^ERROR' "$dir/load-errors.txt" || true) (see $dir/load-errors.txt)"
  compare_counts "$dir" psql "$url" -X -q
}

cmd_cron_restore() {
  local url=""; while [ $# -gt 0 ]; do case "$1" in --db-url) url="$2"; shift 2 ;; *) die "unknown option $1" ;; esac; done
  [ -n "$url" ] || die "--db-url is required."
  local name dir; name="$(resolve_name latest | cut -f1)"
  dir="$BACKUP_HOME/open/$name"; [ -f "$dir/cron-jobs.json" ] || dir="$(open_backup "$name" "$(resolve_name latest | cut -f2)")"
  jq -r '.[] | "select cron.schedule(" + (.jobname // "null" | if . == "null" then "null" else @sh end) + ", " + (.schedule | @sh) + ", " + (.command | @sh) + ");"' "$dir/cron-jobs.json" \
    | sed "s/'null'/null/" | psql "$url" -X -q -At
  say "Scheduled jobs restored. Check: SELECT jobname FROM cron.job;"
}

cmd_files_restore() {
  need rclone
  local purl="" skey=""
  while [ $# -gt 0 ]; do case "$1" in --project-url) purl="$2"; shift 2 ;; --service-key) skey="$2"; shift 2 ;; *) die "unknown option $1" ;; esac; done
  [ -n "$purl" ] && [ -n "$skey" ] || die "--project-url and --service-key are required."
  have_r2 || die "Set the R2 settings."
  export RCLONE_CONFIG_SRC_TYPE=s3 RCLONE_CONFIG_SRC_PROVIDER=Cloudflare RCLONE_CONFIG_SRC_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" \
    RCLONE_CONFIG_SRC_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" RCLONE_CONFIG_SRC_ENDPOINT="https://${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com"
  local tmp="$BACKUP_HOME/files"; mkdir -p "$tmp"
  rclone copy "SRC:$BACKUP_BUCKET/files/current" "$tmp" --transfers 8 --stats 0
  local b f
  for b in "$tmp"/*/; do
    b="$(basename "$b")"
    # Make the bucket if the project does not have it yet (public buckets stay public in the schema restore).
    curl -sS -o /dev/null -X POST "${purl%/}/storage/v1/bucket" -H "Authorization: Bearer $skey" -H 'Content-Type: application/json' -d "{\"id\":\"$b\",\"name\":\"$b\"}" || true
    (cd "$tmp/$b" && find . -type f | while read -r f; do
      curl -sS -o /dev/null -X POST "${purl%/}/storage/v1/object/$b/${f#./}" -H "Authorization: Bearer $skey" -H 'x-upsert: true' --data-binary "@$f"
    done)
    say "Uploaded bucket $b"
  done
}


# One company's records from the opened local copy into live (20261231028). Only the kinds people edit
# (products, categories, customers, suppliers, staff details, assets, zones, recipes): never sales,
# payments, stock or books. Missing rows come back, changed rows are put back as in the backup; stock,
# balances, points, PINs and roles are never taken from the backup. Only that company is closed while
# it runs. Without --apply nothing is written: it shows what would change.
# In this order: what others link to comes first (customers -> delivery_zones, products -> suppliers).
COMPANY_TABLES="delivery_zones suppliers product_categories expense_categories petty_cash_categories business_assets products customers employees recipes"
cmd_restore_company() {
  need psql; need docker
  local tenant="${1:?restore-company TENANT_ID [--apply] [TABLE...]}"; shift
  [[ "$tenant" =~ ^[0-9a-f-]{36}$ ]] || die "TENANT_ID is the company id (Console > Companies)."
  local apply=false tables=() t
  for t in "$@"; do if [ "$t" = --apply ]; then apply=true; else tables+=("$t"); fi; done
  [ ${#tables[@]} -gt 0 ] || read -r -a tables <<<"$COMPANY_TABLES"
  for t in "${tables[@]}"; do [[ " $COMPANY_TABLES " == *" $t "* ]] || die "$t is not restored this way. Allowed: $COMPANY_TABLES"; done
  # Whatever order they were typed in, bring them back parents first.
  local ordered=() o
  for o in $COMPANY_TABLES; do for t in "${tables[@]}"; do [ "$t" = "$o" ] && ordered+=("$o"); done; done
  tables=("${ordered[@]}")
  local name; name="$(cat "$BACKUP_HOME/local-restore.txt" 2>/dev/null)" || die "Open the backup first: scripts/db-backup.sh restore NAME"
  docker exec "$LOCAL_CONTAINER" pg_isready -U postgres -q || die "The local copy is not running. Run: scripts/db-backup.sh restore $name"

  say "Checking the backup's schema version matches live"
  local mine live_mig
  mine="$(local_psql -d postgres -At -c "select max(version) from supabase_migrations.schema_migrations")"
  live_mig="$(live_psql -c "select max(version) from supabase_migrations.schema_migrations")"
  [ "$mine" = "$live_mig" ] || die "The backup is at migration $mine but live is at $live_mig: the columns may differ. Copy the rows by hand (runbook section 6)."
  local company; company="$(live_psql -c "select name from public.tenants where id = '$tenant'")"
  [ -n "$company" ] || die "No company $tenant on live."
  say "Company: $company. Backup: $name. $([ "$apply" = true ] && echo 'APPLYING' || echo 'Dry run, nothing is written')."

  local work="$BACKUP_HOME/company-$tenant"; mkdir -p "$work"
  local sql="$work/merge.sql"
  : > "$sql"
  for t in "${tables[@]}"; do
    local_psql -d postgres -c "\\copy (select * from public.\"$t\" where business_id in (select id from public.businesses where tenant_id = '$tenant')) to stdout with csv" > "$work/$t.csv"
    {
      echo "CREATE TEMP TABLE restore_in (LIKE public.\"$t\" INCLUDING DEFAULTS);"
      echo "\\copy restore_in from '$work/$t.csv' with csv"
      echo "SELECT public.backup_restore_company_merge('$t', '$tenant', $apply)::text;"
      echo "DROP TABLE restore_in;"
    } >> "$sql"
  done

  if [ "$apply" = true ]; then
    say "Safety backup of live as it is now (kept 30 days)"
    cmd_now
    local safety; safety="$(list_names hourly | head -1 | cut -f1)"
    live_psql -c "select public.backup_pin('$safety', 30)" >/dev/null
    say "Closing $company only (everyone else keeps working)"
    live_psql -c "select public.backup_company_maintenance_set('$tenant', true, 'Bringing back records from a backup')" >/dev/null
  fi
  local out
  if ! out="$( { echo "BEGIN;"; cat "$sql"; echo "COMMIT;"; } | live_psql -f - 2>&1)"; then
    [ "$apply" = true ] && live_psql -c "select public.backup_company_maintenance_set('$tenant', false)" >/dev/null
    die "Stopped and rolled back, live is as it was: $out"
  fi
  echo "$out" | jq -r 'select(type == "object") | "\(.table): \(.missing) missing, \(.changed) changed" + (if .inserted + .updated > 0 then ", brought back \(.inserted) and put back \(.updated)" else "" end) + (if (.links_cleared // 0) > 0 then " (\(.links_cleared) links to a record not on live: left empty unless it comes back above)" else "" end)' 2>/dev/null || echo "$out"
  if [ "$apply" = true ]; then
    live_psql -c "select public.backup_company_maintenance_set('$tenant', false)" >/dev/null
    say "Done. $company is open again; its owner and staff were emailed. Check a few records in the app."
  else
    say "Nothing written. Run again with --apply to bring these back."
  fi
  rm -rf "$work"
}

case "${1:-}" in
  list) shift; cmd_list "$@" ;;
  now) cmd_now ;;
  get) shift; cmd_get "$@" ;;
  restore) shift; cmd_restore "$@" ;;
  check) cmd_check ;;
  psql) shift; cmd_psql "$@" ;;
  stop) cmd_stop ;;
  restore-production) shift; cmd_restore_production "$@" ;;
  restore-project) shift; cmd_restore_project "$@" ;;
  files-restore) shift; cmd_files_restore "$@" ;;
  cron-restore) shift; cmd_cron_restore "$@" ;;
  maintenance) shift; cmd_maintenance "$@" ;;
  restore-company) shift; cmd_restore_company "$@" ;;
  *) sed -n '2,24p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
