import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "../../core/config.js";
import type { OperatorIR } from "../../ir/model.js";
import { compileIR } from "../build.js";
import { roundtripIR } from "../roundtrip.js";
import { validateCompilableIR } from "../validate.js";
import { compilerMatrix } from "./registry.js";
import { findExternalDependencies, isolateOpenApiAction } from "../../operations/integration/dependencies.js";
import type { MatrixCase, MatrixCaseResult, MatrixGateResult } from "./model.js";

async function readIR(path: string): Promise<OperatorIR> {
    return JSON.parse(await readFile(resolve(path), "utf8")) as OperatorIR;
}
function gate(gateName: MatrixGateResult["gate"], pass: boolean, details?: string): MatrixGateResult {
    return { gate: gateName, status: pass ? "PASS" : "FAIL", details };
}
function openApiShape(test: MatrixCase, artifact: ReturnType<typeof compileIR>): string[] {
    if (!test.expectedOpenApi) {
        return [];
    }
    const collection = test.expectedOpenApi.placement === "trigger"
        ? artifact.definition.triggers
        : artifact.definition.actions;
    const action = Object.values(collection).find((item) => {
        const inputs = item.inputs as Record<string, unknown> | undefined;
        const host = inputs?.host as Record<string, unknown> | undefined;
        return host?.operationId === test.expectedOpenApi?.operationId;
    });
    if (!action) {
        return [`Missing ${test.expectedOpenApi.placement} operationId ${test.expectedOpenApi.operationId}`];
    }
    const inputs = action.inputs as Record<string, unknown> | undefined;
    const parameters = (inputs?.parameters ?? {}) as Record<string, unknown>;
    const actualKeys = Object.keys(parameters).sort();
    const expectedKeys = [...test.expectedOpenApi.parameterKeys].sort();
    return JSON.stringify(actualKeys) === JSON.stringify(expectedKeys)
        ? []
        : [`Parameter keys differ. Expected ${expectedKeys.join(", ")}; got ${actualKeys.join(", ")}`];
}
function missingBricks(ir: OperatorIR, expected: string[]): string[] {
    const actual = new Set(ir.nodes.map((node) => node.brick));
    return expected.filter((brick) => !actual.has(brick));
}
async function runCase(test: MatrixCase): Promise<MatrixCaseResult> {
    const gates: MatrixGateResult[] = [];
    try {
        const ir = await readIR(test.fixture);
        const validation = validateCompilableIR(ir);
        gates.push(gate("validate", validation.valid, validation.issues.map((issue) => issue.code).join(", ")));
        if (!validation.valid) {
            return { id: test.id, family: test.family, microsoft: test.microsoft, gates, success: false };
        }
        const artifact = compileIR(ir);
        gates.push(gate("build", Boolean(artifact.definition)));
        const missing = missingBricks(ir, test.expectedBricks);
        const shapeIssues = [
            ...missing.map((brick) => `Fixture misses expected brick: ${brick}`),
            ...openApiShape(test, artifact),
        ];
        gates.push(gate("shape", shapeIssues.length === 0, shapeIssues.join("; ") || undefined));
        if (test.expectedOpenApi) {
            const collection = test.expectedOpenApi.placement === "trigger" ? artifact.definition.triggers : artifact.definition.actions;
            const action = Object.values(collection).find((item) => {
                const inputs = item.inputs as Record<string, unknown> | undefined;
                const host = inputs?.host as Record<string, unknown> | undefined;
                return host?.operationId === test.expectedOpenApi?.operationId;
            });
            if (action) {
                const before = findExternalDependencies(action);
                const isolated = isolateOpenApiAction(action);
                gates.push(gate("dependencies", isolated.remaining.length === 0, before.length ? `Sanitized ${isolated.sanitized.length} donor dependency reference(s).` : undefined));
            }
        } else {
            gates.push({ gate: "dependencies", status: "NOT_APPLICABLE", details: "Not an OpenAPI matrix case." });
        }
        const roundtrip = roundtripIR(ir);
        gates.push(gate("roundtrip", roundtrip.equivalent, roundtrip.differences.join("; ")));
        if (test.negatives?.length) {
            const failures: string[] = [];
            for (const negative of test.negatives) {
                const invalid = await readIR(negative.fixture);
                const result = validateCompilableIR(invalid);
                const codes = new Set(result.issues.map((issue) => issue.code));
                const missingCodes = negative.expectedCodes.filter((code) => !codes.has(code));
                if (result.valid || missingCodes.length) {
                    failures.push(`${negative.fixture}: ${missingCodes.join(", ") || "unexpected PASS"}`);
                }
            }
            gates.push(gate("negative", failures.length === 0, failures.join("; ")));
        }
        else {
            gates.push({ gate: "negative", status: "MISSING", details: "Negative coverage is required but no fixture is registered." });
        }
    }
    catch (error) {
        gates.push(gate("build", false, error instanceof Error ? error.message : String(error)));
    }
    return {
        id: test.id,
        family: test.family,
        microsoft: test.microsoft,
        gates,
        success: gates.every((item) => item.status !== "FAIL" && item.status !== "MISSING"),
    };
}
function textReport(results: MatrixCaseResult[]): string {
    const lines = ["AGL Power Platform Operator - Compiler Matrix", ""];
    for (const result of results) {
        lines.push(`${result.success ? "PASS" : "FAIL"} ${result.id} [${result.family}] Microsoft=${result.microsoft}`);
        for (const currentGate of result.gates) {
            lines.push(`  ${currentGate.gate.padEnd(10)} ${currentGate.status}${currentGate.details ? ` - ${currentGate.details}` : ""}`);
        }
    }
    const passed = results.filter((item) => item.success).length;
    lines.push("", `TOTAL ${results.length}`, `PASSED ${passed}`, `FAILED ${results.length - passed}`);
    return `${lines.join("\n")}\n`;
}
export async function runCompilerMatrix() {
    const results: MatrixCaseResult[] = [];
    for (const test of compilerMatrix) {
        results.push(await runCase(test));
    }
    const directory = resolve(config.outputDir, "compiler-matrix");
    await mkdir(directory, { recursive: true });
    const report = {
        version: 1,
        generatedAt: new Date().toISOString(),
        total: results.length,
        passed: results.filter((item) => item.success).length,
        failed: results.filter((item) => !item.success).length,
        results,
    };
    await writeFile(resolve(directory, "report.json"), JSON.stringify(report, null, 2), "utf8");
    await writeFile(resolve(directory, "report.txt"), textReport(results), "utf8");
    return { directory, report, text: textReport(results) };
}