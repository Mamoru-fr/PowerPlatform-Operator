#!/usr/bin/env bash
#
# regression-runner.sh — macOS/Linux version of regression-runner.ps1
#
# Runs the global regression gates and writes a text + JSON report
# to the output directory. Native console output is never captured
# into the reports.
#
# Usage:
#   ./regression-runner.sh [--flow-id <id>] [--solution-id <id>]
#                          [--ir-file <file>] [--output-dir <dir>]
#
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/.."

FLOW_ID="af183d61-9827-f111-8342-0022489a401e"
SOLUTION_ID="c648c73b-fa1d-f111-8341-6045bdde7f5d"
IR_FILE="./examples/compiler-hello.json"
OUTPUT_DIRECTORY="./output/regression"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --flow-id)
            [[ $# -ge 2 ]] || { printf 'Missing value for %s\n' "$1" >&2; exit 2; }
            FLOW_ID="$2"; shift 2 ;;
        --solution-id)
            [[ $# -ge 2 ]] || { printf 'Missing value for %s\n' "$1" >&2; exit 2; }
            SOLUTION_ID="$2"; shift 2 ;;
        --ir-file)
            [[ $# -ge 2 ]] || { printf 'Missing value for %s\n' "$1" >&2; exit 2; }
            IR_FILE="$2"; shift 2 ;;
        --output-dir)
            [[ $# -ge 2 ]] || { printf 'Missing value for %s\n' "$1" >&2; exit 2; }
            OUTPUT_DIRECTORY="$2"; shift 2 ;;
        *)
            printf 'Unknown option: %s\n' "$1" >&2
            exit 2 ;;
    esac
done

HAS_FAILURE=0
RESULTS_FILE="$(mktemp)"
trap 'rm -f "$RESULTS_FILE"' EXIT

mkdir -p "$OUTPUT_DIRECTORY"
TEXT_REPORT_PATH="$OUTPUT_DIRECTORY/regression-report.txt"
JSON_REPORT_PATH="$OUTPUT_DIRECTORY/regression-report.json"

# ------------------------------------------------------------ helpers

now_ms() {
    node -p 'Date.now()'
}

timestamp() {
    node -p 'const d=new Date();const p=(n,w=2)=>String(n).padStart(w,"0");const off=-d.getTimezoneOffset();const sg=off<0?"-":"+";const a=Math.abs(off);d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+" "+p(d.getHours())+":"+p(d.getMinutes())+":"+p(d.getSeconds())+"."+p(d.getMilliseconds(),3)+" "+sg+p(Math.trunc(a/60))+":"+p(a%60)'
}

duration_seconds() {
    awk "BEGIN{printf \"%.2f\", $1/1000}"
}

report_line() {
    printf '%s\n' "$1" >> "$TEXT_REPORT_PATH"
}

write_console_and_report() {
    printf '%s\n' "$1"
    report_line "$1"
}

add_result() {
    # gate \t status \t exitCode \t durationSeconds \t assertions (joined with \x1f)
    printf '%s\t%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$4" "$5" >> "$RESULTS_FILE"
}

run_gate() {
    local name="$1"
    shift
    printf '\n'
    printf '================================================================\n'
    printf 'GATE: %s\n' "$name"
    printf 'COMMAND: npm %s\n' "$*"
    # bash 3.2 (macOS) treats a format starting with '-' as an option:
    # the separator must go through '%s'.
    printf '%s\n' '----------------------------------------------------------------'
    report_line ''
    report_line '================================================================'
    report_line "GATE: $name"
    report_line "STARTED: $(timestamp)"
    report_line "COMMAND: npm $*"
    report_line 'NOTE: native console output intentionally excluded from reports'
    report_line '----------------------------------------------------------------'

    local started status=0 duration_ms duration_s state
    started=$(now_ms)
    # Native output stays attached to the console.
    # It is never piped, redirected, decoded or copied into the report.
    npm "$@" || status=$?
    duration_ms=$(( $(now_ms) - started ))
    duration_s=$(duration_seconds "$duration_ms")

    if [[ $status -eq 0 ]]; then
        state="PASS"
    else
        state="FAIL"
        HAS_FAILURE=1
    fi

    report_line "STATUS: $state"
    report_line "EXIT CODE: $status"
    report_line "DURATION: $duration_s s"
    report_line "FINISHED: $(timestamp)"

    add_result "$name" "$state" "$status" "$duration_s" ""

    if [[ "$state" == "PASS" ]]; then
        printf 'PASS: %s\n' "$name"
    else
        printf 'FAIL: %s\n' "$name"
    fi
}

artifact_assertions_node() {
    FLOW_ID="$FLOW_ID" SOLUTION_ID="$SOLUTION_ID" \
        node --input-type=module <<'EOF'
import { readFileSync } from "node:fs";

const assertEqual = (name, actual, expected) => {
    if (String(actual) !== String(expected)) {
        throw new Error(
            `Assertion '${name}' failed. Expected '${expected}', got '${actual}'.`
        );
    }
    return `${name} = ${expected}`;
};

const readJsonArtifact = (path) => {
    return JSON.parse(readFileSync(path, "utf8"));
};

const flowId = process.env.FLOW_ID;
const solutionId = process.env.SOLUTION_ID;

const connector = readJsonArtifact(`output/connectors/${flowId}.json`);
const ir = readJsonArtifact(`output/ir/${flowId}.json`);
const roundtrip = readJsonArtifact("output/compiler/roundtrip-report.json");
const workspace = readJsonArtifact(
    `output/workspace-index/${solutionId}/index.json`
);

const assertions = [
    assertEqual("connector.count", connector.count, 15),
    assertEqual("ir.nodes", ir.nodes.length, 62),
    assertEqual("ir.edges", ir.edges.length, 144),
    assertEqual(
        "ir.opaque",
        ir.nodes.filter((node) => node.support === "opaque").length,
        0
    ),
    assertEqual("ir.risk", ir.risk, "HIGH"),
    assertEqual("compiler.equivalent", roundtrip.equivalent, true),
    assertEqual("compiler.differences", roundtrip.differences.length, 0),
    assertEqual("workspace.flows", workspace.summary.flows, 46),
    assertEqual("workspace.nodes", workspace.summary.nodes, 111),
    assertEqual("workspace.detailedEdges", workspace.summary.detailedEdges, 434),
    assertEqual("workspace.impactEdges", workspace.summary.impactEdges, 239),
    assertEqual("workspace.errors", workspace.errors.length, 0),
    assertEqual("workspace.cachedFlows", workspace.summary.cachedFlows, 46),
    assertEqual("workspace.refreshedFlows", workspace.summary.refreshedFlows, 0),
];

for (const assertion of assertions) {
    console.log(`PASS: ${assertion}`);
}
EOF
}

run_artifact_assertions() {
    printf '\n'
    printf '================================================================\n'
    printf 'GATE: Artifact baseline assertions\n'
    report_line ''
    report_line '================================================================'
    report_line 'GATE: Artifact baseline assertions'
    report_line '----------------------------------------------------------------'

    local started status=0 output duration_ms duration_s
    started=$(now_ms)
    output=$(artifact_assertions_node 2>&1) || status=$?
    duration_ms=$(( $(now_ms) - started ))
    duration_s=$(duration_seconds "$duration_ms")

    if [[ $status -eq 0 ]]; then
        printf '%s\n' "$output"
        printf '%s\n' "$output" | while IFS= read -r line; do
            report_line "$line"
        done
        report_line 'STATUS: PASS'
        report_line "DURATION: $duration_s s"
        add_result "Artifact baseline assertions" "PASS" 0 "$duration_s" \
            "$(printf '%s' "$output" | tr '\n' '\037')"
        printf 'PASS: Artifact baseline assertions\n'
    else
        printf 'FAIL: %s\n' "$output"
        report_line "FAIL: $output"
        report_line 'STATUS: FAIL'
        report_line "DURATION: $duration_s s"
        add_result "Artifact baseline assertions" "FAIL" 1 "$duration_s" "$output"
        HAS_FAILURE=1
        printf 'FAIL: Artifact baseline assertions\n'
    fi
}

write_summary() {
    printf '\n'
    printf '================================================================\n'
    printf 'SUMMARY\n'
    report_line ''
    report_line '================================================================'
    report_line 'SUMMARY'
    report_line '================================================================'

    while IFS=$'\t' read -r gate state exit_code duration_s _assertions; do
        local line
        line=$(printf '%-30s %-4s exit=%s duration=%ss' \
            "$gate" "$state" "$exit_code" "$duration_s")
        printf '%s\n' "$line"
        report_line "$line"
    done < "$RESULTS_FILE"

    local total passed failed
    total=$(wc -l < "$RESULTS_FILE" | tr -d ' ')
    passed=$(grep -c $'\tPASS\t' "$RESULTS_FILE" || true)
    failed=$(grep -c $'\tFAIL\t' "$RESULTS_FILE" || true)

    write_console_and_report ''
    write_console_and_report "TOTAL: $total"
    write_console_and_report "PASSED: $passed"
    write_console_and_report "FAILED: $failed"
    write_console_and_report "Finished: $(timestamp)"
    write_console_and_report "Text report: $TEXT_REPORT_PATH"
    write_console_and_report "JSON report: $JSON_REPORT_PATH"

    RESULTS_FILE="$RESULTS_FILE" JSON_REPORT_PATH="$JSON_REPORT_PATH" \
        PASSED="$passed" FAILED="$failed" TOTAL="$total" \
        FLOW_ID="$FLOW_ID" SOLUTION_ID="$SOLUTION_ID" IR_FILE="$IR_FILE" \
        node --input-type=module <<'EOF'
import { readFileSync, writeFileSync } from "node:fs";

const lines = readFileSync(process.env.RESULTS_FILE, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "");

const gates = lines.map((line) => {
    const [gate, status, exitCode, durationSeconds, assertions] = line.split("\t");
    return {
        gate,
        status,
        exitCode: Number(exitCode),
        durationSeconds: Number(durationSeconds),
        assertions: (assertions || "")
            .split("\u001f")
            .filter((assertion) => assertion !== ""),
    };
});

const report = {
    version: 3,
    generatedAt: new Date().toISOString(),
    repository: process.cwd(),
    flowId: process.env.FLOW_ID,
    solutionId: process.env.SOLUTION_ID,
    irFile: process.env.IR_FILE,
    writeOperations: "DISABLED",
    nativeConsoleCaptured: false,
    encoding: "UTF-8-no-BOM",
    passed: Number(process.env.PASSED),
    failed: Number(process.env.FAILED),
    total: Number(process.env.TOTAL),
    success: Number(process.env.FAILED) === 0,
    gates,
};

writeFileSync(
    process.env.JSON_REPORT_PATH,
    JSON.stringify(report, null, 2) + "\n",
    "utf8"
);
EOF
}

# ------------------------------------------------------------ run

printf 'AGL Power Platform Operator - Regression Report v3\n' > "$TEXT_REPORT_PATH"

HEADER_LINES="
Started: $(timestamp)
Repository: $(pwd)
FlowId: $FLOW_ID
SolutionId: $SOLUTION_ID
IrFile: $IR_FILE
Write operations: DISABLED
Native console captured: NO
Encoding: UTF-8-no-BOM"

printf '%s\n' "$HEADER_LINES" | while IFS= read -r line; do
    write_console_and_report "$line"
done

if [[ ! -f "$IR_FILE" ]]; then
    printf 'Required file not found: %s\n' "$IR_FILE" >&2
    exit 1
fi

unset CONFIRM_WRITE CONFIRM_PROBE_ROLLBACK AUTH_DEBUG

export FLOW_ID
export SOLUTION_ID
export IR_FILE

run_gate "TypeScript check" run check
run_gate "Command registry" run command:list
run_gate "Connector recognition" run connector:inspect
run_gate "IR import" run ir:import
run_gate "Compiler validation" run compile:validate
run_gate "Compiler build" run compile:build
run_gate "Compiler round-trip" run compile:roundtrip
run_gate "Workspace index first pass" run workspace:index
run_gate "Workspace index cache pass" run workspace:index

run_artifact_assertions
write_summary

if [[ $HAS_FAILURE -ne 0 ]]; then
    printf 'Regression suite FAILED.\n'
    exit 1
fi

printf 'Regression suite PASSED.\n'
exit 0
