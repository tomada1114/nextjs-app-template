#!/usr/bin/env bash
# Prepare a fresh clone or a cloud environment: Node, pnpm, dependencies, Git hook.
#
# Versions are read from .node-version and package.json, never written here. Safe to run
# again. Needs the network and no secret; reads and writes no environment file.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

fail() {
  printf '%s: %s\nExpected: %s\nActual: %s\nNext: %s\n' "$1" "$2" "$3" "$4" "$5" >&2
  exit 1
}

wanted_node="$(tr -d '[:space:]' <.node-version)"
actual_node="$(node --version 2>/dev/null || echo none)"
if [[ "${actual_node#v}" != "${wanted_node%%.*}."* ]]; then
  fail ERR_SETUP_NODE "This repository runs on another Node.js major version." \
    "Node.js ${wanted_node}, from .node-version" "${actual_node}" \
    "install it with a version manager, or set it in the cloud environment, then run this again."
fi

# Any pnpm will do: package.json pins the exact version, and pnpm switches itself to it.
if ! command -v pnpm >/dev/null 2>&1; then
  wanted_pnpm="$(node -p 'require("./package.json").packageManager.split("+")[0]')"
  # From another directory: npm refuses to run where package.json names pnpm.
  (cd / && npm install --global "${wanted_pnpm}")
fi

pnpm install --frozen-lockfile

echo "Ready. Check it with: pnpm check:quick"
