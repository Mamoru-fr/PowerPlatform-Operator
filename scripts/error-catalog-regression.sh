#!/usr/bin/env bash
#
# error-catalog-regression.sh — macOS/Linux version of error-catalog-regression.ps1
#
# Decision D6: every error code emitted by the core has a catalog entry
# (human message + suggestion), and compile:validate output is enriched.
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Error catalog (decision D6) ===\n'
npm run regression:error-catalog
printf 'PASS: Error catalog complete and wired\n'
