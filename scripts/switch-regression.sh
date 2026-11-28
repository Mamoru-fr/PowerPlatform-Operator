#!/usr/bin/env bash
#
# switch-regression.sh — macOS/Linux version of switch-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Main Switch integration ===\n'
npm run regression:switch
printf 'PASS: Switch regression.\n'
npm run regression:switch-roundtrip
printf 'PASS: Switch semantic round-trip regression.\n'
printf 'PASS: Main Switch compiler integration and round-trip\n'
