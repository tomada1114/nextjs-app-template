#!/usr/bin/env bash
# Prepare a fresh clone or a cloud environment: pnpm, Node, dependencies, Git hook.
#
# Versions are read from package.json, never written here. Safe to run again. Needs the
# network and no secret; reads and writes no environment file.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

fail() {
  printf '%s: %s\nExpected: %s\nActual: %s\nNext: %s\n' "$1" "$2" "$3" "$4" "$5" >&2
  exit 1
}

# Any pnpm will do: package.json pins the exact version, and pnpm switches itself to it.
if ! command -v pnpm >/dev/null 2>&1; then
  if ! command -v npm >/dev/null 2>&1; then
    fail ERR_SETUP_NO_PNPM "Nothing here can install the dependencies." \
      "pnpm, or npm to install it with" "neither is on PATH" \
      "install pnpm (https://pnpm.io/installation), then run this again."
  fi
  wanted_pnpm="$(node -p 'require("./package.json").packageManager.split("+")[0]')"
  # From another directory: npm refuses to run where package.json names pnpm.
  (cd / && npm install --global "${wanted_pnpm}")
fi

# Also downloads the Node.js that devEngines.runtime pins, for every `pnpm run`.
pnpm install --frozen-lockfile

echo "Ready. Check it with: pnpm check:quick"
