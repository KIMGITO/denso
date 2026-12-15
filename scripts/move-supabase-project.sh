#!/usr/bin/env bash
# Move the app from one Supabase project to a brand-new, empty one.
#
#   NEW_REF=abcd... NEW_DB_PASSWORD='...' bash scripts/move-supabase-project.sh
#   ... bash scripts/move-supabase-project.sh --from 4     # start again at step 4
#
# Optional: OLD_REF (default: the live project), OLD_ACCESS_TOKEN / NEW_ACCESS_TOKEN when the
# two projects sit in different Supabase accounts (tokens from supabase.com/dashboard/account/tokens;
# default: SUPABASE_ACCESS_TOKEN, else the account you logged the CLI in to).
#
# Steps (each prints what it did; the old project is never changed except step 1's helper):
#  1. Copy the edge-function and vault secrets the code still reads out of the OLD project into
#     .env.supabase-move (gitignored, readable only by you); unused leftovers are listed, not copied. Supabase never shows secret
#     values again, so a locked helper function reads them from inside and is deleted at once.
#  2. Build the database on the NEW project from supabase/migrations (no data is copied).
#  3. Vault secrets (project_url, service_role_key, fcm_webhook_secret...) and edge-function
#     secrets on the NEW project; any value naming the old project now names the new one.
#  4. Deploy every edge function to the NEW project (verify_jwt from supabase/config.toml).
#  5. Copy sign-in settings (site URL, redirect URLs, Google, SMTP, email limits) old -> new.
#  6. Access-rule check on the NEW project (scripts/check-live-grants.sh).
#  7. GitHub secrets: SUPABASE_URL, SUPABASE_ANON_KEY, VITE_SUPABASE_URL,
#     VITE_SUPABASE_ANON_KEY, SUPABASE_DB_PASSWORD (+ SUPABASE_ACCESS_TOKEN if NEW_ACCESS_TOKEN).
#  8. Repo files and the live keys file (~/denso-secrets/live/app.env): the old project ref, URL, key and DB password -> the new ones.
#     Nothing is committed; check `git diff` and commit yourself.
# Uploaded files (Storage) and data are NOT copied: this is a fresh start.
set -uo pipefail
cd "$(dirname "$0")/.."
# The live keys file (there is no project .env any more).
LIVE_ENV="${DENSO_LIVE_ENV:-$HOME/denso-secrets/live/app.env}"
ROOT=$(pwd)

OLD_REF=${OLD_REF:-orhryivuocsjxkwbhfni}
NEW_REF=${NEW_REF:-}
NEW_DB_PASSWORD=${NEW_DB_PASSWORD:-}
OLD_TOKEN=${OLD_ACCESS_TOKEN:-${SUPABASE_ACCESS_TOKEN:-}}
NEW_TOKEN=${NEW_ACCESS_TOKEN:-${SUPABASE_ACCESS_TOKEN:-}}
FROM=1
[ "${1:-}" = "--from" ] && FROM=${2:-1}
VAULT_FILE="$ROOT/.env.supabase-move"
HELPER=zz-move-env-export
SB="npx --yes supabase"

die() { echo; echo "STOPPED at step $STEP: $1"; echo "Fix it, then run again with --from $STEP."; exit 1; }
step() { STEP=$1; echo; echo "== $1. $2"; }
want() { [ "$FROM" -le "$1" ]; }
# Run the CLI as the old or new account.
old_sb() { if [ -n "$OLD_TOKEN" ]; then SUPABASE_ACCESS_TOKEN="$OLD_TOKEN" $SB "$@"; else $SB "$@"; fi; }
new_sb() { if [ -n "$NEW_TOKEN" ]; then SUPABASE_ACCESS_TOKEN="$NEW_TOKEN" $SB "$@"; else $SB "$@"; fi; }
json_rows() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s.slice(s.search(/[[{]/)));console.log(JSON.stringify(Array.isArray(j)?j:j.rows||[]))})'; }
# Values are stored JSON-encoded (one line each, exact).
env_get() { grep -m1 "^$1=" "$VAULT_FILE" | cut -d= -f2- | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{s=s.trim();console.log(s?JSON.parse(s):"")})'; }

STEP=0
[ -n "$NEW_REF" ] || { echo "Set NEW_REF to the new project's ref (the part before .supabase.co)."; exit 1; }
[ -n "$NEW_DB_PASSWORD" ] || { echo "Set NEW_DB_PASSWORD to the new project's database password."; exit 1; }
[ "$NEW_REF" != "$OLD_REF" ] || { echo "NEW_REF is the same as OLD_REF."; exit 1; }
command -v node >/dev/null || { echo "node is needed."; exit 1; }
echo "Moving $OLD_REF  ->  $NEW_REF (starting at step $FROM)"

# ---------------------------------------------------------------------------------------------
if want 1; then
  step 1 "Copy secrets out of the old project"
  names=$(old_sb secrets list --project-ref "$OLD_REF" -o json 2>/dev/null | json_rows \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const r of JSON.parse(s)){const n=r.name||r.Name;if(n&&!/^SUPABASE_/.test(n))console.log(n)}})') \
    || die "couldn't list the old project's secrets (logged in to the right account?)."
  [ -n "$names" ] || die "the old project has no secrets listed."
  echo "Secrets on the old project: $(echo $names | tr '\n' ' ')"
  # Copy only what the code still reads; old leftovers (HF_TOKEN_A/B, HUGGING_FACE_TOKEN...) stay behind.
  used=""; unused=""
  for n in $names; do
    if grep -rqw --include='*.ts' --exclude='*_test.ts' "$n" supabase/functions; then used="$used $n"; else unused="$unused $n"; fi
  done
  names=$(printf '%s\n' $used)
  [ -n "$names" ] || die "none of the old project's secrets are used by the code."
  [ -n "$unused" ] && echo "Not copied (no code reads them):$unused"

  key=$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')
  mkdir -p "supabase/functions/$HELPER"
  cleanup() {
    rm -rf "$ROOT/supabase/functions/$HELPER"
    old_sb functions delete "$HELPER" --project-ref "$OLD_REF" >/dev/null 2>&1
    old_sb secrets unset MOVE_EXPORT_KEY --project-ref "$OLD_REF" --yes >/dev/null 2>&1
  }
  trap cleanup EXIT
  cat > "supabase/functions/$HELPER/index.ts" <<'TS'
// Temporary: deployed by scripts/move-supabase-project.sh, deleted a minute later.
Deno.serve(async (req) => {
  const key = Deno.env.get("MOVE_EXPORT_KEY");
  if (!key || req.headers.get("x-move-key") !== key) return new Response("no", { status: 403 });
  const names: string[] = await req.json();
  return Response.json(Object.fromEntries(names.map((n) => [n, Deno.env.get(n) ?? null])));
});
TS
  old_sb secrets set "MOVE_EXPORT_KEY=$key" --project-ref "$OLD_REF" >/dev/null || die "couldn't set the helper key."
  old_sb functions deploy "$HELPER" --project-ref "$OLD_REF" --no-verify-jwt --use-api >/dev/null \
    || die "couldn't deploy the helper function to the old project."
  body=$(printf '%s\n' $names | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify(s.split("\n").filter(Boolean))))')
  vals=""
  for i in 1 2 3 4 5 6; do   # a new function can take a few seconds to answer
    vals=$(curl -sf -X POST "https://$OLD_REF.supabase.co/functions/v1/$HELPER" \
      -H "x-move-key: $key" -H 'content-type: application/json' -d "$body") && break
    sleep 5
  done
  cleanup; trap - EXIT
  [ -n "$vals" ] || die "the helper function didn't answer."

  old_pw=${OLD_DB_PASSWORD:-$(grep -m1 '^SUPABASE_DB_PASSWORD=' "$LIVE_ENV" | cut -d= -f2- | sed -E 's/^ *"?//; s/"? *$//')}
  old_sb link --project-ref "$OLD_REF" --password "$old_pw" >/dev/null 2>&1 || die "couldn't link the old project to read its vault (set OLD_DB_PASSWORD)."
  vault=$(old_sb db query --linked -o json "select name, decrypted_secret as value from vault.decrypted_secrets order by name" 2>&1 | json_rows) \
    || die "couldn't read the old project's vault."

  umask 077
  { echo "# Copied from $OLD_REF on $(date -u +%F). Secret values: keep private, delete when done."
    printf '%s' "$vals" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const[k,v]of Object.entries(JSON.parse(s)))if(v!==null)console.log(k+"="+JSON.stringify(String(v)))})'
    printf '%s' "$vault" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const r of JSON.parse(s))console.log("VAULT__"+r.name+"="+JSON.stringify(String(r.value)))})'
  } > "$VAULT_FILE"
  chmod 600 "$VAULT_FILE"
  # Same for the vault: keep only names the migrations read.
  for v in $(grep -oE '^VAULT__[A-Za-z0-9_]+' "$VAULT_FILE" | sed 's/^VAULT__//'); do
    grep -rqw "$v" supabase/migrations || { sed -i "/^VAULT__$v=/d" "$VAULT_FILE"; echo "Vault not copied (no migration reads it): $v"; }
  done
  echo "Saved $(grep -c '^[A-Z]' "$VAULT_FILE") values to $VAULT_FILE (helper function deleted)."
fi

[ -f "$VAULT_FILE" ] || { STEP=$FROM; die "$VAULT_FILE is missing; run step 1 first."; }

# Keys of the new project.
keys=$(new_sb projects api-keys --project-ref "$NEW_REF" --reveal -o json 2>/dev/null | json_rows) \
  || { STEP=$FROM; die "couldn't read the new project's API keys (right account? NEW_ACCESS_TOKEN?)."; }
pick() { printf '%s' "$keys" | node -e '
  const want=process.argv[1];let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
  const rows=JSON.parse(s), by=f=>rows.find(f);
  const r = want==="publishable" ? by(r=>r.type==="publishable")||by(r=>r.name==="anon")
          : want==="secret"      ? by(r=>r.type==="secret")
          : by(r=>r.name===want);
  console.log(r ? r.api_key : "")})' "$1"; }
NEW_URL="https://$NEW_REF.supabase.co"
NEW_ANON=$(pick publishable)
[ -n "$NEW_ANON" ] || { STEP=$FROM; die "the new project has no publishable/anon key."; }
# The old vault decides which kind of service key the database used.
OLD_SERVICE=$(env_get VAULT__service_role_key)
if [[ "$OLD_SERVICE" == sb_secret_* ]]; then NEW_SERVICE=$(pick secret); else NEW_SERVICE=$(pick service_role); fi
[ -n "$NEW_SERVICE" ] || NEW_SERVICE=$(pick secret)

# ---------------------------------------------------------------------------------------------
if want 2; then
  step 2 "Build the database on the new project"
  new_sb link --project-ref "$NEW_REF" --password "$NEW_DB_PASSWORD" || die "couldn't link the new project."
  new_sb db push --linked --password "$NEW_DB_PASSWORD" --include-all --yes || die "a migration failed (see above)."
fi

# ---------------------------------------------------------------------------------------------
if want 3; then
  step 3 "Vault and edge-function secrets on the new project"
  new_sb link --project-ref "$NEW_REF" --password "$NEW_DB_PASSWORD" >/dev/null || die "couldn't link the new project."
  sqlf=$(mktemp); secf=$(mktemp); chmod 600 "$sqlf" "$secf"
  OLD_REF="$OLD_REF" NEW_REF="$NEW_REF" NEW_URL="$NEW_URL" NEW_SERVICE="$NEW_SERVICE" node -e '
    const fs=require("fs"), [file,sqlf,secf]=process.argv.slice(1);
    const {OLD_REF,NEW_REF,NEW_URL,NEW_SERVICE}=process.env;
    const swap=v=>v.split(OLD_REF).join(NEW_REF);
    let sql="", sec="";
    for (const line of fs.readFileSync(file,"utf8").split("\n")) {
      const m=line.match(/^([A-Za-z0-9_]+)=(.*)$/); if(!m) continue;
      let [,k,v]=m; v=JSON.parse(v);
      if (k.startsWith("VAULT__")) {
        const name=k.slice(7);
        v = name==="project_url" ? NEW_URL : name==="service_role_key" ? NEW_SERVICE : swap(v);
        const q=s=>"$m0v$"+s+"$m0v$";
        // Two statements: update_secret returns void and create_secret a uuid, so one CASE cannot hold both.
        sql+=`select vault.update_secret(id, ${q(v)}) from vault.secrets where name=${q(name)};
          select vault.create_secret(${q(v)}, ${q(name)}) where not exists (select 1 from vault.secrets where name=${q(name)});\n`;
      } else if (k!=="MOVE_EXPORT_KEY") {
        sec+=k+"="+JSON.stringify(swap(v))+"\n";
      }
    }
    // The database calls functions through these two even if the old vault lacked them.
    for (const [name,v] of [["project_url",NEW_URL],["service_role_key",NEW_SERVICE]])
      if (!sql.includes("$m0v$"+name+"$m0v$")) sql+=`select vault.create_secret($m0v$${v}$m0v$, $m0v$${name}$m0v$);\n`;
    fs.writeFileSync(sqlf,sql); fs.writeFileSync(secf,sec);' "$VAULT_FILE" "$sqlf" "$secf"
  out=$(new_sb db query --linked -f "$sqlf" 2>&1) || { echo "$out" | grep -iE 'error|message' | head -5; rm -f "$sqlf" "$secf"; die "couldn't write the vault."; }
  echo "Vault: $(grep -c 'create_secret' "$sqlf") secrets set."
  if [ -s "$secf" ]; then
    new_sb secrets set --env-file "$secf" --project-ref "$NEW_REF" >/dev/null || { rm -f "$sqlf" "$secf"; die "couldn't set function secrets."; }
    echo "Function secrets: $(wc -l < "$secf") set."
  fi
  rm -f "$sqlf" "$secf"
fi

# ---------------------------------------------------------------------------------------------
if want 4; then
  step 4 "Deploy edge functions to the new project"
  n=0
  for dir in supabase/functions/*/; do
    fn=$(basename "$dir")
    [ -f "$dir/index.ts" ] || continue   # shared code, not a function
    [ "$fn" = "$HELPER" ] && continue
    for attempt in 1 2 3; do
      new_sb functions deploy "$fn" --project-ref "$NEW_REF" --use-api >/dev/null 2>&1 && break
      [ "$attempt" = 3 ] && die "$fn didn't deploy (run: npx supabase functions deploy $fn --project-ref $NEW_REF --use-api)."
      sleep 10
    done
    n=$((n + 1)); echo "  $fn"
  done
  echo "$n functions deployed."
fi

# ---------------------------------------------------------------------------------------------
if want 5; then
  step 5 "Copy sign-in settings"
  if [ -z "$OLD_TOKEN" ] || [ -z "$NEW_TOKEN" ]; then
    echo "Skipped: needs SUPABASE_ACCESS_TOKEN (or OLD_/NEW_ACCESS_TOKEN). Copy Authentication settings by hand."
  else
    api=https://api.supabase.com/v1/projects
    old_auth=$(curl -sf "$api/$OLD_REF/config/auth" -H "Authorization: Bearer $OLD_TOKEN") || die "couldn't read the old sign-in settings."
    smtp_pass=$(grep -m1 '^SMTP_PASS=' "$LIVE_ENV" | cut -d= -f2- | sed -E 's/^"(.*)"$/\1/')
    patch=$(printf '%s' "$old_auth" | OLD_REF="$OLD_REF" NEW_REF="$NEW_REF" SMTP_PASS="$smtp_pass" node -e '
      let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
        const {OLD_REF,NEW_REF,SMTP_PASS}=process.env, o=JSON.parse(s), out={};
        for (const [k,v] of Object.entries(o)) {
          if (v===null || v===undefined) continue;
          if (typeof v==="string" && /^\*+$/.test(v)) continue;      // hidden secret
          out[k] = typeof v==="string" ? v.split(OLD_REF).join(NEW_REF) : v;
        }
        if (out.smtp_host && SMTP_PASS) out.smtp_pass = SMTP_PASS;
        console.log(JSON.stringify(out));})')
    if curl -sf -X PATCH "$api/$NEW_REF/config/auth" -H "Authorization: Bearer $NEW_TOKEN" \
         -H 'content-type: application/json' -d "$patch" >/dev/null; then
      echo "Sign-in settings copied."
    else
      echo "WARNING: the new project refused the copy. Set Authentication > URL configuration, Providers and SMTP by hand."
    fi
  fi
fi

# ---------------------------------------------------------------------------------------------
if want 6; then
  step 6 "Access-rule check"
  new_sb link --project-ref "$NEW_REF" --password "$NEW_DB_PASSWORD" >/dev/null || die "couldn't link the new project."
  # check-live-grants.sh insists on the live ref; point it at the new one for this run.
  sed "s/$OLD_REF/$NEW_REF/" scripts/check-live-grants.sh > "$ROOT/scripts/.move-grants.sh"
  SUPABASE_ACCESS_TOKEN="${NEW_TOKEN:-${SUPABASE_ACCESS_TOKEN:-}}" bash "$ROOT/scripts/.move-grants.sh"; rc=$?; rm -f "$ROOT/scripts/.move-grants.sh"
  [ $rc = 0 ] || die "the access-rule check found problems (listed above)."
fi

# ---------------------------------------------------------------------------------------------
if want 7; then
  step 7 "GitHub secrets"
  repo=$(git remote get-url origin | sed -E 's#.*github.com[:/](.*)\.git$#\1#')
  command -v gh >/dev/null || die "the gh command is needed."
  setgh() { printf '%s' "$2" | gh secret set "$1" --repo "$repo" >/dev/null || die "couldn't set $1 on $repo."; echo "  $1"; }
  setgh SUPABASE_URL "$NEW_URL"
  setgh VITE_SUPABASE_URL "$NEW_URL"
  setgh SUPABASE_ANON_KEY "$NEW_ANON"
  setgh VITE_SUPABASE_ANON_KEY "$NEW_ANON"
  setgh SUPABASE_DB_PASSWORD "$NEW_DB_PASSWORD"
  [ -n "${NEW_ACCESS_TOKEN:-}" ] && setgh SUPABASE_ACCESS_TOKEN "$NEW_ACCESS_TOKEN"
  echo "Set on $repo."
fi

# ---------------------------------------------------------------------------------------------
if want 8; then
  step 8 "Repo files and the live keys file"
  files=$(grep -rlF "$OLD_REF" --exclude-dir={node_modules,.git,dist,target,build,android,docs} \
          --exclude='.env*' --exclude='move-supabase-project.sh' . 2>/dev/null)
  for f in $files; do sed -i "s/$OLD_REF/$NEW_REF/g" "$f"; echo "  $f"; done
  old_anon=$(grep -m1 '^VITE_SUPABASE_ANON_KEY=' "$LIVE_ENV" | cut -d= -f2- | sed -E 's/^"(.*)"$/\1/')
  cp "$LIVE_ENV" "$LIVE_ENV.before-move" && chmod 600 "$LIVE_ENV.before-move"
  NEW_REF="$NEW_REF" OLD_REF="$OLD_REF" OLD_ANON="$old_anon" NEW_ANON="$NEW_ANON" PW="$NEW_DB_PASSWORD" F="$LIVE_ENV" node -e '
    const fs=require("fs"), e=process.env;
    let t=fs.readFileSync(e.F,"utf8").split(e.OLD_REF).join(e.NEW_REF);
    if (e.OLD_ANON) t=t.split(e.OLD_ANON).join(e.NEW_ANON);
    t=t.replace(/^SUPABASE_DB_PASSWORD=.*$/m, "SUPABASE_DB_PASSWORD="+JSON.stringify(e.PW));
    fs.writeFileSync(e.F,t);'
  echo "  $LIVE_ENV (old copy kept as $LIVE_ENV.before-move)"
  echo "Check with: git diff   then commit."
fi

echo
echo "Done. The old project ($OLD_REF) is unchanged; pause it in the dashboard once the new one works."
echo "Delete $VAULT_FILE and $LIVE_ENV.before-move when you no longer need them (they hold secrets)."
