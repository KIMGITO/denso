#!/usr/bin/env bash
# Runs a command with the live app settings (VITE_*) from the live keys file, which replaced the
# project .env on 2026-12-15:  ~/denso-secrets/live/app.env  (or $DENSO_LIVE_ENV).
#
#   bash scripts/with-live-env.sh vite            # npm run dev:live
#   bash scripts/with-live-env.sh vite build      # npm run build
#
# Only VITE_* lines are passed on (the browser build may see nothing else). A value already set in
# the environment wins, so CI (GitHub variables) and deploy-web.sh's test builds are never
# switched to live. When the file is missing (CI), the command runs unchanged.
set -euo pipefail
LIVE_ENV="${DENSO_LIVE_ENV:-$HOME/denso-secrets/live/app.env}"
if [ -f "$LIVE_ENV" ]; then
  while IFS= read -r line; do
    [[ "$line" =~ ^(VITE_[A-Z0-9_]+)=(.*)$ ]] || continue
    name=${BASH_REMATCH[1]}; value=${BASH_REMATCH[2]}
    value=${value#\"}; value=${value%\"}; value=${value#\'}; value=${value%\'}
    [ -n "${!name+x}" ] || export "$name=$value"
  done < "$LIVE_ENV"
fi
exec "$@"
