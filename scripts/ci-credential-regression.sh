#!/usr/bin/env bash
#
# ci-credential-regression.sh — macOS/Linux version of ci-credential-regression.ps1
#
# Verifies the CI delegated credential contract (decision D7, OPS1):
# absent/incomplete environments fail with explicit errors, a complete
# environment resolves through the delegated path, no invented client id.
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== CI delegated credential (secrets -> fresh token) ===\n'
npm run regression:ci-credential
printf 'PASS: CI delegated credential contract\n'
