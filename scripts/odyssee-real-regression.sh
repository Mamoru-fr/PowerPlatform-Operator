#!/usr/bin/env bash
#
# odyssee-real-regression.sh — macOS/Linux version of odyssee-real-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Odyssée real (46 flows live, opacity baseline) ===\n'
npm run regression:odyssee-real
printf 'PASS: Odyssée real regression.\n'
