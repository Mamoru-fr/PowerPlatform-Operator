#!/usr/bin/env bash
#
# foreach-main-regression.sh — macOS/Linux version of foreach-main-regression.ps1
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

success() {
    export IR_FILE="examples/compiler-foreach-main.json"

    npm run compile:validate
    npm run compile:build
    npm run compile:roundtrip

    node --input-type=module - <<'EOF'
import { readFileSync } from "node:fs";

const d = JSON.parse(
    readFileSync("output/compiler/definition.json", "utf8")
);

const loop = d.actions?.process_items;
if (!loop || loop.type !== "Foreach") {
    throw new Error("Expected Foreach");
}
if (loop.foreach !== "@createArray('A','B')") {
    throw new Error("Foreach expression differs");
}
if (loop.actions?.loop_b?.runAfter?.loop_a?.[0] !== "Succeeded") {
    throw new Error("Internal Foreach runAfter missing");
}
if (d.actions?.after_loop?.runAfter?.process_items?.[0] !== "Succeeded") {
    throw new Error("External Foreach runAfter missing");
}
EOF

    printf 'PASS: Main Foreach compiler integration\n'
}

reject() {
    export IR_FILE="examples/compiler-foreach-invalid.json"

    local output status=0
    output=$(npm run compile:validate 2>&1) || status=$?
    printf '%s\n' "$output"

    if [[ $status -eq 0 ]]; then
        printf 'ERROR: Invalid Foreach passed\n' >&2
        exit 1
    fi
    if [[ "$output" != *"FOREACH_BRANCH_INVALID"* ]]; then
        printf 'ERROR: FOREACH_BRANCH_INVALID missing\n' >&2
        exit 1
    fi
    if [[ "$output" != *"FOREACH_EXPRESSION_MISSING"* ]]; then
        printf 'ERROR: FOREACH_EXPRESSION_MISSING missing\n' >&2
        exit 1
    fi
    printf 'PASS: Invalid Foreach rejected\n'
}

printf '\n=== Main Foreach integration ===\n'
success
reject
printf '\nForeach compiler regression PASSED.\n'
