#!/usr/bin/env bash
#
# until-regression.sh — macOS/Linux version of until-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Main Until integration ===\n'
npm run regression:until
printf 'PASS: Main Until compiler integration and round-trip\n'
