#!/bin/bash
# The shop pictures on denso.co.ke's home page: the website's own demo grocery store ("Wanjiru's Groceries",
# website/src/dev/demoStorefront.ts, which uses the site's own photos), photographed on a laptop
# and a phone screen with headless Chrome (capture-store-shots.mjs), saved as WebP in website/public/platform/.
#   bash website/scripts/capture-store-shots.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=website/public/platform
TMP=$(mktemp -d)
PORT=5180
URL="http://localhost:$PORT/?demo=food_grocery"
mkdir -p "$OUT"

VITE_DEMO_SHOP=1 npx vite --config website/vite.config.ts --mode test --port $PORT --strictPort >"$TMP/vite.log" 2>&1 &
VITE=$!
trap 'kill $VITE 2>/dev/null || true; rm -rf "$TMP"' EXIT
for _ in $(seq 1 60); do curl -s -o /dev/null "http://localhost:$PORT/" && break; sleep 1; done

node website/scripts/capture-store-shots.mjs "$URL" "$TMP"
for f in store-desktop store-phone; do
  python3 -I -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], 'WEBP', quality=80, method=6)" \
    "$TMP/$f.png" "$OUT/$f.webp"
done
ls -l "$OUT"
