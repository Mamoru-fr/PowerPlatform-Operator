#!/usr/bin/env bash
#
# flow-category-regression.sh — macOS/Linux version of flow-category-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Flow categories (TEST excluded from business impact) ===\n'
npm run regression:flow-category
printf 'PASS: Flow category regression.\n'
