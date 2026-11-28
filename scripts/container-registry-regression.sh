#!/usr/bin/env bash
#
# container-registry-regression.sh — macOS/Linux version of container-registry-regression.ps1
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

export IR_FILE="examples/compiler-nested-foreach-condition.json"

npm run compile:validate
npm run compile:build
npm run compile:roundtrip

node --input-type=module - <<'EOF'
import { readFileSync } from "node:fs";

const definition = JSON.parse(
    readFileSync("output/compiler/definition.json", "utf8")
);

const loop = definition.actions?.Outer_loop;
if (!loop || loop.type !== "Foreach") {
    throw new Error("Outer Foreach missing.");
}

const condition = loop.actions?.Inner_condition;
if (!condition || condition.type !== "If") {
    throw new Error("Nested Condition missing.");
}
if (!condition.actions?.True_compose) {
    throw new Error("TRUE nested leaf missing.");
}
if (!condition.else?.actions?.False_compose) {
    throw new Error("FALSE nested leaf missing.");
}
EOF

printf 'PASS: recursive container registry Foreach -> Condition\n'
