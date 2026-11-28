#!/usr/bin/env bash
#
# condition-regression.sh — macOS/Linux version of condition-regression.ps1
#
set -euo pipefail
cd "$(dirname "$0")/.."

ORIGINAL_CONDITION_IR_FILE="${CONDITION_IR_FILE-}"

restore_condition_ir_file() {
    if [[ -n "$ORIGINAL_CONDITION_IR_FILE" ]]; then
        export CONDITION_IR_FILE="$ORIGINAL_CONDITION_IR_FILE"
    else
        unset CONDITION_IR_FILE
    fi
}
trap restore_condition_ir_file EXIT

invoke_success() {
    local name="$1" file="$2"
    printf '\n=== %s ===\n' "$name"
    export CONDITION_IR_FILE="$file"

    npm run condition:validate
    npm run condition:build
    npm run condition:roundtrip

    printf 'PASS: %s\n' "$name"
}

invoke_rejection() {
    local name="$1" file="$2" code="$3"
    printf '\n=== %s ===\n' "$name"
    export CONDITION_IR_FILE="$file"

    local output status=0
    output=$(npm run condition:validate 2>&1) || status=$?
    printf '%s\n' "$output"

    if [[ $status -eq 0 ]]; then
        printf 'ERROR: %s unexpectedly succeeded.\n' "$name" >&2
        exit 1
    fi
    if [[ "$output" != *"$code"* ]]; then
        printf 'ERROR: %s failed without expected code %s.\n' "$name" "$code" >&2
        exit 1
    fi
    printf 'PASS: %s rejected with %s\n' "$name" "$code"
}

invoke_success "Condition TRUE/FALSE round-trip" "examples/compiler-condition.json"
invoke_rejection "Missing condition branch" \
    "examples/compiler-condition-missing-branch.json" \
    "CONDITION_BRANCH_MISSING"
invoke_rejection "Invalid condition branch" \
    "examples/compiler-condition-invalid-branch.json" \
    "CONDITION_BRANCH_INVALID"
invoke_rejection "Multiple container parents" \
    "examples/compiler-condition-multiple-parents.json" \
    "MULTIPLE_CONTAINER_PARENTS"

printf '\nCondition compiler regression PASSED.\n'
exit 0
