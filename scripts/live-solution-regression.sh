#!/usr/bin/env bash
#
# live-solution-regression.sh — macOS/Linux version of live-solution-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Live solution (46 flows, opacity baseline) ===\n'
npm run regression:live-solution
printf 'PASS: Live solution regression.\n'
