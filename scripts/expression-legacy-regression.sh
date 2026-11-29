#!/usr/bin/env bash
#
# expression-legacy-regression.sh — macOS/Linux version of expression-legacy-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Legacy Expression (decision D8) ===\n'
npm run regression:expression-legacy
printf 'PASS: Legacy Expression regression.\n'
