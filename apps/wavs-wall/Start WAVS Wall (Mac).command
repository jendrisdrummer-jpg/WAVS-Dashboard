#!/bin/bash
# Double-click to start WAVS Wall from this folder (the first time it downloads what it needs).
# For a normal Mac app instead, download "WAVS Wall.dmg" from the GitHub build (see README).
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  for p in /opt/homebrew/bin /usr/local/bin; do [ -x "$p/node" ] && export PATH="$p:$PATH"; done
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js isn't installed. Download the LTS version from https://nodejs.org, install it, then double-click this file again."
  open "https://nodejs.org"
  read -r -p "Press Return to close."
  exit 1
fi
if [ ! -d node_modules/electron ]; then
  echo "First start: downloading WAVS Wall's parts (a few minutes)…"
  npm install --no-audit --no-fund || { read -r -p "Something went wrong (see above). Press Return to close."; exit 1; }
fi
npx electron . >/dev/null 2>&1 &
disown
