#!/usr/bin/env bash
# Shows (and with --apply, fixes) Supabase Auth's own limits on a project. These are set in the
# Supabase dashboard, not in code, so they can drift. See docs/RATE_LIMITS.md.
#
#   SUPABASE_ACCESS_TOKEN=sbp_... bash scripts/check-auth-limits.sh            # live, read only
#   SUPABASE_ACCESS_TOKEN=sbp_... bash scripts/check-auth-limits.sh --apply    # live, fix
#   PROJECT_REF=alydvbkyxylthxmwsibe ... bash scripts/check-auth-limits.sh     # test project
#
# Live uses NEW_SUPABASE_ACCESS_TOKEN (live moved account). Prints settings only, never secrets.
#
# What --apply sets, and why:
#   mailer_autoconfirm = true  ("Confirm email" OFF). The app proves the email with its own code
#       (auth-otp, users.verified_email). With Supabase's confirm on, every sign-up also used the
#       project-wide hourly email allowance, so after a few sign-ups in an hour EVERY new sign-up
#       failed with "too many". Local dev already runs this way (config.toml enable_confirmations=false).
#   rate_limit_otp = 150       sign-ups + sign-ins per 5 min per IP (was 30). Many phones share one IP.
#   rate_limit_verify = 150    code/link checks per 5 min per IP.
#   rate_limit_email_sent >= 100 per hour (project-wide), only if a custom SMTP is set.
set -euo pipefail

PROJECT_REF="${PROJECT_REF:-eotlehntswllsvzhtioy}"
API="https://api.supabase.com/v1/projects/${PROJECT_REF}/config/auth"
if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  echo "Set SUPABASE_ACCESS_TOKEN first (Supabase > Account > Access Tokens)." >&2
  exit 1
fi

OUT="$(mktemp)"; trap 'rm -f "$OUT"' EXIT

show() {
  python3 - "$OUT" <<'EOF'
import json, sys
d = json.load(open(sys.argv[1]))
keys = sorted(k for k in d if k.startswith("rate_limit_"))
print(f"  mailer_autoconfirm (Confirm email OFF): {d.get('mailer_autoconfirm')}")
print(f"  custom SMTP set: {'yes' if d.get('smtp_host') else 'no'}")
for k in keys:
    print(f"  {k}: {d.get(k)}")
if not d.get("mailer_autoconfirm"):
    print("\n  PROBLEM: 'Confirm email' is ON. Every sign-up uses the project-wide email allowance.")
# Only matters while Supabase itself emails on sign-up (Confirm email ON).
if not d.get("mailer_autoconfirm") and (d.get("rate_limit_email_sent") or 0) < 30:
    print("  PROBLEM: rate_limit_email_sent is under 30 an hour for the WHOLE project.")
if (d.get("rate_limit_otp") or 0) < 100:
    print("  NOTE: rate_limit_otp (sign-ups/sign-ins per 5 min per IP) is low for shared mobile IPs.")
EOF
}

code="$(curl -s -o "$OUT" -w '%{http_code}' "$API" -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}")"
[ "$code" = "200" ] || { echo "Supabase refused ($code)." >&2; exit 1; }
echo "Project ${PROJECT_REF} now:"
show

if [ "${1:-}" != "--apply" ]; then
  echo; echo "Read only. Run again with --apply to set the recommended values."
  exit 0
fi

body="$(python3 - "$OUT" <<'EOF'
import json, sys
d = json.load(open(sys.argv[1]))
patch = {"mailer_autoconfirm": True, "rate_limit_otp": 150, "rate_limit_verify": 150}
if d.get("smtp_host") and (d.get("rate_limit_email_sent") or 0) < 100:
    patch["rate_limit_email_sent"] = 100
print(json.dumps(patch))
EOF
)"
code="$(curl -s -o "$OUT" -w '%{http_code}' -X PATCH "$API" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" -H "Content-Type: application/json" -d "$body")"
[ "$code" = "200" ] || { echo "Supabase refused the change ($code):" >&2; cat "$OUT" >&2; exit 1; }
echo; echo "Changed. Project ${PROJECT_REF} now:"
show
