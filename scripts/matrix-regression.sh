#!/usr/bin/env bash
#
# matrix-regression.sh — macOS/Linux version of matrix-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Compiler matrix ===\n'
npm run regression:matrix
printf 'PASS: Compiler matrix\n'
