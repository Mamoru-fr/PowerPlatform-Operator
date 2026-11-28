#!/usr/bin/env bash
#
# workspace-cache-regression.sh — macOS/Linux version of workspace-cache-regression.ps1
#
# Etag-first cache design (decision Alexis): metadata-only fetch first,
# heavy clientdata download only for new or changed flows. The regression
# proves the invariant: a cached flow never costs a heavy fetch.
# Requires SOLUTION_ID (defaults to the regression solution) and live auth.
#
set -euo pipefail
cd "$(dirname "$0")/.."

export SOLUTION_ID="${SOLUTION_ID:-c648c73b-fa1d-f111-8341-6045bdde7f5d}"

printf '\n=== Workspace etag-first cache (live) ===\n'
npm run regression:workspace-cache
printf 'PASS: Workspace etag-first cache\n'
