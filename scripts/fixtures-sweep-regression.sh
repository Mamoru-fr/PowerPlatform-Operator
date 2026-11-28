#!/usr/bin/env bash
#
# fixtures-sweep-regression.sh — macOS/Linux version of fixtures-sweep-regression.ps1
#
# Broad anti-regression net over the whole examples/ corpus:
# every fixture must be declared (valid / validate-only / invalid),
# valid ones must build AND round-trip, invalid ones must be rejected
# with cataloged error codes (D6).
#
set -euo pipefail
cd "$(dirname "$0")/.."

printf '\n=== Fixtures sweep (whole corpus) ===\n'
npm run regression:fixtures-sweep
printf 'PASS: Fixtures sweep\n'
