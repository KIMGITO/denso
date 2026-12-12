#!/usr/bin/env bash
# Creates a lean VS Code profile "Denso" with only the extensions this project uses.
# Your other extensions stay installed in the Default profile (nothing is removed).
# Opens one window once (to create the profile). Then open the project with:   code --profile Denso .
set -euo pipefail
NEEDED=(
  denoland.vscode-deno esbenp.prettier-vscode bradlc.vscode-tailwindcss
  anthropic.claude-code bierner.markdown-mermaid pkief.material-icon-theme tomoki1207.pdf
)
code --profile Denso --new-window "$(dirname "$0")/.." >/dev/null 2>&1 &
sleep 10
for e in "${NEEDED[@]}"; do code --profile Denso --install-extension "$e" --force; done
echo "Done. From now on open the project with:  code --profile Denso ."
