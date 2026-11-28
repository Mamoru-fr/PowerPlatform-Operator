#!/usr/bin/env bash
#
# foreach-context-regression.sh — macOS/Linux version of foreach-context-regression.ps1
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

invoke_foreach_context_success() {
    export IR_FILE="examples/compiler-foreach-item.json"

    npm run compile:validate
    npm run compile:roundtrip

    printf 'PASS: item() and items() context round-trip\n'
}

invoke_expected_validation_code() {
    local file="$1" code="$2"
    export IR_FILE="$file"

    local output status=0
    output=$(npm run compile:validate 2>&1) || status=$?
    printf '%s\n' "$output"

    if [[ $status -eq 0 || "$output" != *"$code"* ]]; then
        printf 'ERROR: Expected validation code %s.\n' "$code" >&2
        exit 1
    fi
    printf 'PASS: %s\n' "$code"
}

invoke_foreach_context_success
invoke_expected_validation_code \
    "examples/compiler-item-outside.json" \
    "ITERATION_CONTEXT_MISSING"
invoke_expected_validation_code \
    "examples/compiler-items-unknown.json" \
    "LOOP_TARGET_NOT_FOUND"

printf '\nForeach context regression PASSED.\n'
