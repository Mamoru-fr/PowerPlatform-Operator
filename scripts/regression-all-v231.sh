#!/usr/bin/env bash
#
# regression-all-v231.sh — macOS/Linux version of regression-all-v231.ps1
#
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/.."

"$SCRIPT_DIR/regression-runner.sh"
"$SCRIPT_DIR/dataverse-regression.sh"
"$SCRIPT_DIR/condition-regression.sh"
"$SCRIPT_DIR/condition-main-regression.sh"

printf '\nALL V2.3.1 REGRESSION SUITES PASSED.\n'
