#!/usr/bin/env bash
#
# ci-auth-acquire.sh — acquire the CI credential (device code flow).
# The user selects the account; the values go into GitHub repository secrets.
# Nothing is written to disk (decision D7).
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Operator — CI credential acquisition ===\n'
./node_modules/.bin/tsx lib/auth/ci-acquire.ts
