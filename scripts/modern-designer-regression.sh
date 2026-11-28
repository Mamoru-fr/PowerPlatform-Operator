#!/usr/bin/env bash
#
# modern-designer-regression.sh — macOS/Linux version of modern-designer-regression.ps1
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

export IR_FILE="examples/compiler-modern-foreach.json"

npm run compile:validate
npm run compile:build

node --input-type=module - <<'EOF'
import { readFileSync } from "node:fs";

const d = JSON.parse(
    readFileSync("output/compiler/definition.json", "utf8")
);

const loop = d.actions?.Process_items;
if (!loop) {
    throw new Error("Process_items normalization missing");
}
if (loop.actions?.Named_item?.inputs !== "@items('Process_items')") {
    throw new Error("Named items() reference was not rewritten");
}
if (!loop.metadata?.operationMetadataId) {
    throw new Error("Foreach operationMetadataId missing");
}
if (!loop.actions?.Current_item?.metadata?.operationMetadataId) {
    throw new Error("Nested metadata missing");
}
EOF

printf 'PASS: modern Foreach naming/rewrite/metadata\n'

export IR_FILE="examples/compiler-name-collision.json"

output=""
status=0
output=$(npm run compile:validate 2>&1) || status=$?
printf '%s\n' "$output"

if [[ $status -eq 0 || "$output" != *"NORMALIZED_ACTION_NAME_COLLISION"* ]]; then
    printf 'ERROR: Collision was not rejected\n' >&2
    exit 1
fi
printf 'PASS: NORMALIZED_ACTION_NAME_COLLISION\n'
