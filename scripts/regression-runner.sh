#!/usr/bin/env bash
#
# regression-runner.sh — macOS/Linux version of regression-runner.ps1
#
# Runs the global regression gates and writes a text + JSON report
# to the output directory. Native command output is suppressed.
#
# Usage:
#   ./regression-runner.sh [--flow-id <id>] [--solution-id <id>]
#                          [--ir-file <file>] [--output-dir <dir>]
# Identifiers come from TEST_FLOW_ID / SOLUTION_ID or explicit arguments.
#
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/.."

IR_FILE="./examples/compiler-hello.json"
OUTPUT_DIRECTORY="./output/regression"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --flow-id)
            [[ $# -ge 2 ]] || { printf 'Missing value for %s\n' "$1" >&2; exit 2; }
            export TEST_FLOW_ID="$2"; shift 2 ;;
        --solution-id)
            [[ $# -ge 2 ]] || { printf 'Missing value for %s\n' "$1" >&2; exit 2; }
            export SOLUTION_ID="$2"; shift 2 ;;
        --ir-file)
            [[ $# -ge 2 ]] || { printf 'Missing value for %s\n' "$1" >&2; exit 2; }
            IR_FILE="$2"; shift 2 ;;
        --output-dir)
            [[ $# -ge 2 ]] || { printf 'Missing value for %s\n' "$1" >&2; exit 2; }
            OUTPUT_DIRECTORY="$2"; shift 2 ;;
        *)
            printf 'Unknown option.\n' >&2
            exit 2 ;;
    esac
done

id_status=0
IDS=$(node --import tsx --input-type=module --eval '
    import { getRequiredEnvironmentValue } from "./src/lib/core/environment.ts";
    import { parseFlowId, parseSolutionId } from "./src/lib/core/identifiers.ts";
    function requiredId(name, parser, missing, invalid) {
        let value;
        try { value = getRequiredEnvironmentValue(name); } catch { process.exit(missing); }
        try { return parser(value); } catch { process.exit(invalid); }
    }
    const flow = requiredId("TEST_FLOW_ID", parseFlowId, 11, 12);
    const solution = requiredId("SOLUTION_ID", parseSolutionId, 13, 14);
    console.log(flow + "\n" + solution);
' 2>/dev/null) || id_status=$?
case "$id_status" in
    0) ;;
    11) printf 'Missing TEST_FLOW_ID.\n' >&2; exit 2 ;;
    12) printf 'Invalid TEST_FLOW_ID.\n' >&2; exit 2 ;;
    13) printf 'Missing SOLUTION_ID.\n' >&2; exit 2 ;;
    14) printf 'Invalid SOLUTION_ID.\n' >&2; exit 2 ;;
    *) printf 'Regression identifier preflight failed.\n' >&2; exit 2 ;;
esac
FLOW_ID="${IDS%%$'\n'*}"
SOLUTION_ID="${IDS#*$'\n'}"

HAS_FAILURE=0
mkdir -p "$OUTPUT_DIRECTORY" 2>/dev/null || { printf 'Cannot create report directory.\n' >&2; exit 1; }
RESULTS_FILE="$OUTPUT_DIRECTORY/.regression-results-$$"
(set -o noclobber; : > "$RESULTS_FILE") 2>/dev/null || { printf 'Cannot create results file.\n' >&2; exit 1; }
trap 'rm -f "$RESULTS_FILE" 2>/dev/null' EXIT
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
    { printf '%s\n' "$1" >> "$TEXT_REPORT_PATH"; } 2>/dev/null || {
        printf 'Cannot write text report.\n' >&2
        exit 1
    }
}

write_console_and_report() {
    printf '%s\n' "$1"
    report_line "$1"
}

add_result() {
    # gate \t status \t exitCode \t durationSeconds \t assertions (joined with \x1f)
    { printf '%s\t%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$4" "$5" >> "$RESULTS_FILE"; } 2>/dev/null || {
        printf 'Cannot write results.\n' >&2
        exit 1
    }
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
    report_line 'NOTE: sortie masquée pour confidentialité'
    report_line '----------------------------------------------------------------'

    local started status=0 duration_ms duration_s state
    started=$(now_ms)
    (unset REGRESSION_BASELINE_JSON; npm "$@") >/dev/null 2>&1 || status=$?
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

    local note=""
    [[ "$state" == "PASS" ]] || note="sortie masquée pour confidentialité"
    add_result "$name" "$state" "$status" "$duration_s" "$note"

    if [[ "$state" == "PASS" ]]; then
        printf 'PASS: %s\n' "$name"
    else
        printf 'FAIL: %s (exit=%s; sortie masquée pour confidentialité)\n' "$name" "$status"
    fi
}

artifact_assertions_node() {
    FLOW_ID="$FLOW_ID" SOLUTION_ID="$SOLUTION_ID" \
        node --import tsx --input-type=module 2>/dev/null <<'EOF'
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getOutputDirectory } from "./src/lib/core/output-directory.ts";

const check = (name, condition) => {
    if (!condition) throw new Error(`Assertion failed: ${name}`);
    return name;
};

const readJsonArtifact = (path) => {
    return JSON.parse(readFileSync(path, "utf8"));
};

const flowId = process.env.FLOW_ID;
const solutionId = process.env.SOLUTION_ID;
const outputDirectory = getOutputDirectory();

try {
const connector = readJsonArtifact(join(outputDirectory, "connectors", `${flowId}.json`));
const ir = readJsonArtifact(join(outputDirectory, "ir", `${flowId}.json`));
const roundtrip = readJsonArtifact(join(outputDirectory, "compiler", "roundtrip-report.json"));
const workspace = readJsonArtifact(
    join(outputDirectory, "workspace-index", solutionId, "index.json")
);

const assertions = [
    check("connector.count is nonnegative", Number.isInteger(connector.count) && connector.count >= 0),
    check("ir.nodes and ir.edges are arrays", Array.isArray(ir.nodes) && Array.isArray(ir.edges)),
    check("ir.opaque = 0", ir.nodes.every((node) => node && node.support !== "opaque")),
    check("compiler.equivalent = true", roundtrip.equivalent === true),
    check("compiler.differences = 0", Array.isArray(roundtrip.differences) && roundtrip.differences.length === 0),
    check("workspace.flows >= 46", Number.isInteger(workspace.summary?.flows) && workspace.summary.flows >= 46),
    check("workspace.errors = 0", Array.isArray(workspace.errors) && workspace.errors.length === 0),
    check("workspace.cachedFlows = workspace.flows", Number.isInteger(workspace.summary.cachedFlows) && workspace.summary.cachedFlows === workspace.summary.flows),
    check("workspace.refreshedFlows = 0", workspace.summary.refreshedFlows === 0),
];

for (const assertion of assertions) {
    console.log(`PASS: ${assertion}`);
}
} catch (error) {
    console.log(error instanceof Error && error.message.startsWith("Assertion failed:")
        ? error.message
        : "Artifact missing, invalid, or unreadable.");
    process.exitCode = 1;
}
EOF
}

baseline_assertions_node() {
    FLOW_ID="$FLOW_ID" SOLUTION_ID="$SOLUTION_ID" \
        node --import tsx src/lib/core/regression-baseline-cli.ts 2>/dev/null
}

run_baseline_assertions() {
    local status=0 output state
    output=$(baseline_assertions_node) || status=$?
    if [[ -z "$output" ]]; then
        output="FAIL: Baseline validation could not run."
        status=1
    fi
    case "$status" in
        0) state=PASS ;;
        3) state=MISSING; HAS_FAILURE=1 ;;
        *) state=FAIL; HAS_FAILURE=1 ;;
    esac
    report_line ''
    report_line 'GATE: Verified regression baseline'
    write_console_and_report "$output"
    report_line "STATUS: $state"
    add_result "Verified regression baseline" "$state" "$status" "0.00" "$output"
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
        [[ -n "$output" ]] || output="Artifact assertions could not run."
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

    local total passed failed missing
    total=$(wc -l < "$RESULTS_FILE" | tr -d ' ')
    passed=$(grep -c $'\tPASS\t' "$RESULTS_FILE" || true)
    failed=$(grep -c $'\tFAIL\t' "$RESULTS_FILE" || true)
    missing=$(grep -c $'\tMISSING\t' "$RESULTS_FILE" || true)

    write_console_and_report ''
    write_console_and_report "TOTAL: $total"
    write_console_and_report "PASSED: $passed"
    write_console_and_report "FAILED: $failed"
    write_console_and_report "MISSING: $missing"
    write_console_and_report "Finished: $(timestamp)"
    if ! RESULTS_FILE="$RESULTS_FILE" JSON_REPORT_PATH="$JSON_REPORT_PATH" \
        PASSED="$passed" FAILED="$failed" MISSING="$missing" TOTAL="$total" \
        node --input-type=module 2>/dev/null <<'EOF'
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
    repository: "[REDACTED]",
    flowId: "[REDACTED]",
    solutionId: "[REDACTED]",
    irFile: "[REDACTED]",
    writeOperations: "DISABLED",
    nativeConsoleCaptured: false,
    encoding: "UTF-8-no-BOM",
    passed: Number(process.env.PASSED),
    failed: Number(process.env.FAILED),
    missing: Number(process.env.MISSING),
    total: Number(process.env.TOTAL),
    success: Number(process.env.FAILED) === 0 && Number(process.env.MISSING) === 0,
    gates,
};

writeFileSync(
    process.env.JSON_REPORT_PATH,
    JSON.stringify(report, null, 2) + "\n",
    "utf8"
);
EOF
    then
        printf 'Cannot write JSON report.\n' >&2
        return 1
    fi
    write_console_and_report "Reports written to configured directory."
}

# ------------------------------------------------------------ run

{ printf 'Power Platform Operator - Regression Report v3\n' > "$TEXT_REPORT_PATH"; } 2>/dev/null || {
    printf 'Cannot write text report.\n' >&2
    exit 1
}

HEADER_LINES="
Started: $(timestamp)
Repository: [REDACTED]
FlowId: [REDACTED]
SolutionId: [REDACTED]
IrFile: [REDACTED]
Write operations: DISABLED
Native console captured: NO (output suppressed)
Encoding: UTF-8-no-BOM"

printf '%s\n' "$HEADER_LINES" | while IFS= read -r line; do
    write_console_and_report "$line"
done

if [[ ! -f "$IR_FILE" ]]; then
    printf 'Required IR file not found.\n' >&2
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
run_baseline_assertions
write_summary

if [[ $HAS_FAILURE -ne 0 ]]; then
    printf 'Regression suite FAILED.\n'
    exit 1
fi

printf 'Regression suite PASSED.\n'
exit 0
