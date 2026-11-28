#!/usr/bin/env bash
#
# hold-safety-regression.sh — macOS/Linux version of hold-safety-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Compiler HOLD safety guard ===\n'
npm run regression:hold-safety
printf 'PASS: Compiler HOLD safety guard\n'
