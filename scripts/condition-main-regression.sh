#!/usr/bin/env bash
#
# condition-main-regression.sh — macOS/Linux version of condition-main-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

ORIGINAL_IR_FILE="${IR_FILE-}"

restore_ir_file() {
    if [[ -n "$ORIGINAL_IR_FILE" ]]; then
        export IR_FILE="$ORIGINAL_IR_FILE"
    else
        unset IR_FILE
    fi
}
trap restore_ir_file EXIT

printf '\n=== Main compiler Condition integration ===\n'
export IR_FILE="examples/compiler-condition-main.json"

npm run compile:validate
npm run compile:build
npm run compile:roundtrip

printf 'PASS: Main compiler Condition integration\n'
