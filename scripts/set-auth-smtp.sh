#!/usr/bin/env bash
# Makes Supabase Auth's own emails (sign-up confirmation, password reset, magic link) go out
# through Resend from accounts@<sending domain>, like the app's other emails.
#
# Run:  SUPABASE_ACCESS_TOKEN=sbp_... bash scripts/set-auth-smtp.sh
#   token: Supabase > Account > Access Tokens. RESEND_API_KEY is read from the live keys file,
#   ~/denso-secrets/live/app.env (or $DENSO_LIVE_ENV); for the test project, RESEND_TEST_API_KEY from .env.test.
# Only the SMTP fields and the email rate limit change; every other Auth setting stays as it is.
set -euo pipefail

PROJECT_REF="${PROJECT_REF:-eotlehntswllsvzhtioy}"
SENDER="${AUTH_SENDER_EMAIL:-accounts@interlockingblockbuilders.co.ke}"
SENDER_NAME="${AUTH_SENDER_NAME:-Denso POS}"
EMAILS_PER_HOUR="${AUTH_EMAILS_PER_HOUR:-100}"
API="https://api.supabase.com/v1/projects/${PROJECT_REF}/config/auth"

if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  echo "Set SUPABASE_ACCESS_TOKEN first (Supabase > Account > Access Tokens)." >&2
  exit 1
fi
cd "$(dirname "$0")/.."
if [ "$PROJECT_REF" = alydvbkyxylthxmwsibe ]; then KEY_FILE=.env.test; KEY_NAME=RESEND_TEST_API_KEY
else KEY_FILE="${DENSO_LIVE_ENV:-$HOME/denso-secrets/live/app.env}"; KEY_NAME=RESEND_API_KEY; fi
RESEND_KEY="$(grep -E "^\s*${KEY_NAME}\s*=" "$KEY_FILE" 2>/dev/null | head -1 | sed -E 's/^[^=]*=\s*//; s/\s*$//; s/^"(.*)"$/\1/')"
if [ -z "$RESEND_KEY" ]; then
  echo "$KEY_NAME is not in $KEY_FILE." >&2
  exit 1
fi

body="$(python3 -c 'import json,sys; print(json.dumps({
  "smtp_admin_email": sys.argv[1], "smtp_sender_name": sys.argv[2],
  "smtp_host": "smtp.resend.com", "smtp_port": "465", "smtp_user": "resend",
  "smtp_pass": sys.argv[3], "rate_limit_email_sent": int(sys.argv[4])}))' \
  "$SENDER" "$SENDER_NAME" "$RESEND_KEY" "$EMAILS_PER_HOUR")"

code="$(curl -s -o /tmp/set-auth-smtp.out -w '%{http_code}' -X PATCH "$API" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" -H "Content-Type: application/json" -d "$body")"
if [ "$code" != "200" ]; then
  echo "Supabase refused ($code):" >&2
  cat /tmp/set-auth-smtp.out >&2
  rm -f /tmp/set-auth-smtp.out
  exit 1
fi

python3 - /tmp/set-auth-smtp.out <<'EOF'
import json, sys
d = json.load(open(sys.argv[1]))
for k in ("smtp_admin_email", "smtp_sender_name", "smtp_host", "smtp_port", "smtp_user", "rate_limit_email_sent"):
    print(f"{k}: {d.get(k)}")
print("smtp_pass:", "set" if d.get("smtp_pass") else "MISSING")
EOF
rm -f /tmp/set-auth-smtp.out
echo "Done. Sign up with a new email: the confirmation should come from \"$SENDER_NAME\" <$SENDER>."
