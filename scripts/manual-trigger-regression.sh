#!/usr/bin/env bash
#
# manual-trigger-regression.sh — macOS/Linux version of manual-trigger-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Manual trigger Modern Designer compatibility ===\n'
npm run regression:manual-trigger
printf 'PASS: Manual trigger required array regression.\n'
