#!/usr/bin/env bash
# lint.sh — OPS2 gate: oxlint (eslint-compatible, TS7-compatible).
# Errors block (exit 1); warnings are visible but non-blocking (tracked debt).
set -euo pipefail
cd "$(dirname "$0")/.."
printf '\n=== Lint (oxlint) ===\n'
npm run lint
printf 'PASS: lint\n'
