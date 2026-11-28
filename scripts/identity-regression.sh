#!/usr/bin/env bash
#
# identity-regression.sh — macOS/Linux version of identity-regression.ps1
#
# Verifies the identity service two-mode contract (decision D7):
# injected credential used as-is, fresh credential per execution,
# JWT claim decoding for `operator whoami`.
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Identity service (two-mode auth) ===\n'
npm run regression:identity
printf 'PASS: Identity service two-mode contract\n'
