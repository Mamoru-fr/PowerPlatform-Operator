#!/usr/bin/env bash
#
# workspace-cache-regression.sh — macOS/Linux version of workspace-cache-regression.ps1
#
# Etag-first cache design (decision Alexis): metadata-only fetch first,
# heavy clientdata download only for new or changed flows. The regression
# proves the invariant: a cached flow never costs a heavy fetch.
# Requires SOLUTION_ID and live authentication.
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Workspace etag-first cache (live) ===\n'
npm run regression:workspace-cache
printf 'PASS: Workspace etag-first cache\n'
