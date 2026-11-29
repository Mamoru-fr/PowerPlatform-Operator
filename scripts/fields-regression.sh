#!/usr/bin/env bash
#
# fields-regression.sh — macOS/Linux version of fields-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Jupiter core utility brick (core/fields.ts) ===\n'
npm run regression:fields
printf 'PASS: Core fields regression.\n'
