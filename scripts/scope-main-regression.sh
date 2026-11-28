#!/usr/bin/env bash
#
# scope-main-regression.sh — macOS/Linux version of scope-main-regression.ps1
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
    local file="$1"
    export IR_FILE="$file"

    npm run compile:validate
    npm run compile:build
    npm run compile:roundtrip

    node --input-type=module - <<'EOF'
import { readFileSync } from "node:fs";

const definition = JSON.parse(
    readFileSync("output/compiler/definition.json", "utf8")
);

const scope = definition.actions?.work_scope;
if (!scope || scope.type !== "Scope") {
    throw new Error("Expected Scope");
}
if (scope.actions?.scope_b?.runAfter?.scope_a?.[0] !== "Succeeded") {
    throw new Error("Internal Scope runAfter missing");
}
if (definition.actions?.after_scope?.runAfter?.work_scope?.[0] !== "Succeeded") {
    throw new Error("External Scope runAfter missing");
}
EOF

    printf 'PASS: Main Scope compiler integration\n'
}

reject() {
    local file="$1"
    export IR_FILE="$file"

    local output status=0
    output=$(npm run compile:validate 2>&1) || status=$?
    printf '%s\n' "$output"

    if [[ $status -eq 0 || "$output" != *"SCOPE_BRANCH_INVALID"* ]]; then
        printf 'ERROR: Expected SCOPE_BRANCH_INVALID\n' >&2
        exit 1
    fi
    printf 'PASS: Invalid Scope branch rejected\n'
}

printf '\n=== Main Scope integration ===\n'
success "examples/compiler-scope-main.json"
reject "examples/compiler-scope-invalid-branch.json"
printf '\nScope compiler regression PASSED.\n'
