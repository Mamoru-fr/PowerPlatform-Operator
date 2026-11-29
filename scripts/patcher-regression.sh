#!/usr/bin/env bash
#
# patcher-regression.sh — macOS/Linux version of patcher-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Semantic patcher (plan/apply/rollback write path) ===\n'
npm run regression:patcher
printf 'PASS: Semantic patcher regression.\n'
