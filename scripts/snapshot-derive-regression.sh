#!/usr/bin/env bash
#
# snapshot-derive-regression.sh — macOS/Linux version of snapshot-derive-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Snapshot derivation presets ===\n'
npm run check
printf 'PASS: Snapshot derivation sources compile.\n'
