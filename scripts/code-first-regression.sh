#!/usr/bin/env bash
#
# code-first-regression.sh — macOS/Linux version of code-first-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Code-first loop (pull/edit/push/verify/undo, live test flow) ===\n'
npm run regression:code-first
printf 'PASS: Code-first loop regression.\n'
