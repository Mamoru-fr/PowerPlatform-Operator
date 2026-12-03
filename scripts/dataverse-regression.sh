#!/usr/bin/env bash
#
# dataverse-regression.sh — macOS/Linux version of dataverse-regression.ps1
#
# Usage:
#   ./dataverse-regression.sh [-c <connection-reference-name>]
#
set -euo pipefail
cd "$(dirname "$0")/.."

CONNECTION_REFERENCE_NAME="example_sharedcommondataserviceforapps"

while [[ $# -gt 0 ]]; do
    case "$1" in
        -c|--connection-reference-name)
            [[ $# -ge 2 ]] || { printf 'Missing value for %s\n' "$1" >&2; exit 2; }
            CONNECTION_REFERENCE_NAME="$2"
            shift 2
            ;;
        *)
            printf 'Unknown option: %s\n' "$1" >&2
            exit 2
            ;;
    esac
done

ORIGINAL_IR_FILE="${IR_FILE-}"
ORIGINAL_REFERENCE="${DATAVERSE_CONNECTION_REFERENCE_NAME-}"

restore_env() {
    if [[ -n "$ORIGINAL_IR_FILE" ]]; then
        export IR_FILE="$ORIGINAL_IR_FILE"
    else
        unset IR_FILE
    fi
    if [[ -n "$ORIGINAL_REFERENCE" ]]; then
        export DATAVERSE_CONNECTION_REFERENCE_NAME="$ORIGINAL_REFERENCE"
    else
        unset DATAVERSE_CONNECTION_REFERENCE_NAME
    fi
}
trap restore_env EXIT

invoke_expected_success() {
    local name="$1" ir_file="$2"
    printf '\n=== %s ===\n' "$name"
    export IR_FILE="$ir_file"

    npm run compile:validate
    npm run compile:build
    npm run compile:roundtrip

    printf 'PASS: %s\n' "$name"
}

invoke_expected_delete_rejection() {
    local ir_file="$1"
    printf '\n=== Delete Row rejection ===\n'
    export IR_FILE="$ir_file"

    local output status=0
    output=$(npm run compile:validate 2>&1) || status=$?
    printf '%s\n' "$output"

    if [[ $status -eq 0 ]]; then
        printf 'ERROR: Delete Row validation unexpectedly succeeded.\n' >&2
        exit 1
    fi
    if [[ "$output" != *"CRITICAL_BRICK_DISABLED"* ]]; then
        printf 'ERROR: Delete Row failed without CRITICAL_BRICK_DISABLED.\n' >&2
        exit 1
    fi
    printf 'PASS: Delete Row is explicitly rejected.\n'
}

export DATAVERSE_CONNECTION_REFERENCE_NAME="$CONNECTION_REFERENCE_NAME"

invoke_expected_success \
    "List Rows and Create Row" \
    "examples/compiler-dataverse.json"
invoke_expected_success \
    "Row Trigger, Get Row and Update Row" \
    "examples/compiler-dataverse-trigger.json"
invoke_expected_delete_rejection \
    "examples/compiler-dataverse-delete-rejected.json"

printf '\nDataverse compiler regression PASSED.\n'
exit 0
