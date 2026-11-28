#!/usr/bin/env bash
#
# artifact-security-regression.sh — macOS/Linux version of artifact-security-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Artifact security policy ===\n'
npm run regression:artifact-security
printf 'PASS: Artifact security policy\n'
