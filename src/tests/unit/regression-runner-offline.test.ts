import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const root = join(process.cwd(), `.regression-runner-offline-fixture-${process.pid}`);
let ownsFixture = false;
const flow = "00000000-0000-4000-8000-000000000003";
const solution = "00000000-0000-4000-8000-000000000006";
const pwshAvailable = spawnSync("pwsh", ["-NoProfile", "-Command", "exit 0"]).status === 0;
type Options = { flows?: number; opaque?: boolean; equivalent?: boolean; differences?: boolean; errors?: boolean; cached?: number; refreshed?: number; missing?: boolean; gateFails?: boolean; baseline?: string; dotEnvBaseline?: boolean; risk?: string; jsonWriteFails?: boolean; relativeOutput?: boolean; outputCase?: "current" | "root-current" | "baseline-mismatch" | "invalid-artifact" | "missing" };
const baseline = {
    flow: { connectorCount: 2, nodes: 0, edges: 0, risk: "LOW" },
    workspace: { nodes: 112, detailedEdges: 435, impactEdges: 240 },
};

function fixture(options: Options = {}) {
    if (ownsFixture) {
        rmSync(root, { recursive: true, force: true });
        ownsFixture = false;
    }
    mkdirSync(root);
    ownsFixture = true;
    for (const dir of ["scripts", "src/lib/core", "output/connectors", "output/ir", "output/compiler", `output/workspace-index/${solution}`]) {
        mkdirSync(join(root, dir), { recursive: true });
    }
    for (const file of ["scripts/regression-runner.sh", "scripts/regression-runner.ps1", "src/lib/core/environment.ts", "src/lib/core/identifiers.ts", "src/lib/core/output-directory.ts", "src/lib/core/regression-baseline-cli.ts"]) {
        copyFileSync(file, join(root, file));
    }
    const write = (file: string, value: unknown) => writeFileSync(join(root, file), JSON.stringify(value));
    if (!options.missing) write(`output/connectors/${flow}.json`, { count: 2 });
    write(`output/ir/${flow}.json`, { nodes: options.opaque ? [{ support: "opaque" }] : [], edges: [], risk: options.risk ?? "LOW" });
    write("output/compiler/roundtrip-report.json", { equivalent: options.equivalent ?? true, differences: options.differences ? ["synthetic"] : [] });
    const flows = options.flows ?? 47;
    write(`output/workspace-index/${solution}/index.json`, {
        summary: { flows, nodes: 112, detailedEdges: 435, impactEdges: 240, cachedFlows: options.cached ?? flows, refreshedFlows: options.refreshed ?? 0 },
        errors: options.errors ? ["synthetic"] : [],
    });
    if (options.outputCase && options.outputCase !== "missing") {
        const prefix = options.outputCase === "root-current" ? "" : "custom output/";
        for (const dir of ["connectors", "ir", "compiler", `workspace-index/${solution}`]) {
            mkdirSync(join(root, prefix, dir), { recursive: true });
        }
        write(`${prefix}connectors/${flow}.json`, { count: options.outputCase === "baseline-mismatch" ? 9 : 2 });
        write(`${prefix}ir/${flow}.json`, { nodes: options.outputCase === "invalid-artifact" ? [{ support: "opaque" }] : [], edges: [], risk: "LOW" });
        write(`${prefix}compiler/roundtrip-report.json`, { equivalent: true, differences: [] });
        write(`${prefix}workspace-index/${solution}/index.json`, {
            summary: { flows, nodes: 112, detailedEdges: 435, impactEdges: 240, cachedFlows: flows, refreshedFlows: 0 },
            errors: [],
        });
        if (options.outputCase === "current" || options.outputCase === "root-current") write(`output/connectors/${flow}.json`, { count: 9 });
    }
    writeFileSync(join(root, "fixture.json"), "{}");
    if (options.dotEnvBaseline) writeFileSync(join(root, ".env"), `REGRESSION_BASELINE_JSON='${JSON.stringify(baseline)}'\n`);
    if (options.jsonWriteFails) mkdirSync(join(root, `reports-${flow.toUpperCase()}`, "regression-report.json"), { recursive: true });
}

function run(runtime: "bash" | "pwsh", options: Options = {}) {
    fixture(options);
    const command = runtime === "bash"
        ? `npm() { printf '%s %s\\n' "$FLOW_ID" "$SOLUTION_ID"; printf '%s\\n' "$FLOW_ID" >&2; if [[ "$GATE_FAILS" == 1 ]]; then return 23; fi; }
           export -f npm
           exec bash scripts/regression-runner.sh --ir-file fixture.json --output-dir "reports-$TEST_FLOW_ID"`
        : `function global:npm { Write-Output "$env:FLOW_ID $env:SOLUTION_ID"; Write-Warning $env:FLOW_ID; $global:LASTEXITCODE = if ($env:GATE_FAILS -eq '1') { 23 } else { 0 } }
           & ./scripts/regression-runner.ps1 -IrFile fixture.json -OutputDirectory "reports-$env:TEST_FLOW_ID"`;
    const result = spawnSync(runtime, runtime === "bash" ? ["-c", command] : ["-NoProfile", "-Command", command], {
        cwd: root, encoding: "utf8",
        env: { PATH: process.env.PATH, HOME: root, TEST_FLOW_ID: flow.toUpperCase(), SOLUTION_ID: solution, GATE_FAILS: options.gateFails ? "1" : "0", REGRESSION_BASELINE_JSON: options.baseline, OUTPUT_DIR: options.outputCase === "root-current" ? "" : options.outputCase ? options.relativeOutput ? "custom output" : join(root, "custom output") : undefined },
    });
    const reportDir = join(root, `reports-${flow.toUpperCase()}`);
    return {
        result,
        text: readFileSync(join(reportDir, "regression-report.txt"), "utf8"),
        json: options.jsonWriteFails ? "" : readFileSync(join(reportDir, "regression-report.json"), "utf8"),
    };
}

afterEach(() => {
    if (ownsFixture) rmSync(root, { recursive: true, force: true });
    ownsFixture = false;
});

describe.each([
    { runtime: "bash" as const, skip: process.platform === "win32" },
    { runtime: "pwsh" as const, skip: !pwshAvailable || process.platform === "win32" },
])("regression runner offline: $runtime", ({ runtime, skip }) => {
    it.skipIf(skip).each([46, 47])("keeps workspace minimum with %s flows and marks the baseline missing", (flows) => {
        const { result, text, json } = run(runtime, { flows });
        expect(result.status).not.toBe(0);
        const report = JSON.parse(json);
        expect(report.success).toBe(false);
        expect(report.gates.find((gate: { gate: string }) => gate.gate === "Artifact baseline assertions").status).toBe("PASS");
        expect(report.gates.find((gate: { gate: string }) => gate.gate === "Verified regression baseline").status).toBe("MISSING");
        expect(text).toContain("MISSING");
        expect(text).toContain("workspace.flows >= 46");
        expect(text).not.toContain("connector.count = 15");
        expect(text).not.toContain("ir.nodes = 62");
    });

    it.skipIf(skip)("does not load a baseline from the synthetic local dotenv file", () => {
        const { result, json } = run(runtime, { dotEnvBaseline: true });
        expect(result.status).not.toBe(0);
        expect(JSON.parse(json).gates.find((gate: { gate: string }) => gate.gate === "Verified regression baseline").status).toBe("MISSING");
    });

    it.skipIf(skip).each([46, 47])("passes with verified synthetic references and %s flows", (flows) => {
        const { result, text, json } = run(runtime, { flows, baseline: JSON.stringify(baseline) });
        const report = JSON.parse(json);
        expect(result.status).toBe(0);
        expect(report.success).toBe(true);
        expect(report.gates.find((gate: { gate: string }) => gate.gate === "Verified regression baseline").status).toBe("PASS");
        expect(result.stdout).toContain("Reports written to configured directory.");
        expect(text).toContain("Reports written to configured directory.");
    });

    it.skipIf(skip).each([
        { outputCase: "current" as const, artifact: "PASS", verified: "PASS", success: true },
        { outputCase: "current" as const, relativeOutput: true, artifact: "PASS", verified: "PASS", success: true },
        { outputCase: "root-current" as const, artifact: "PASS", verified: "PASS", success: true },
        { outputCase: "baseline-mismatch" as const, artifact: "PASS", verified: "FAIL", success: false },
        { outputCase: "invalid-artifact" as const, artifact: "FAIL", verified: "FAIL", success: false },
        { outputCase: "missing" as const, artifact: "FAIL", verified: "FAIL", success: false },
    ])("uses configured artifacts rather than stale defaults: $outputCase", ({ outputCase, relativeOutput, artifact, verified, success }) => {
        const { result, json } = run(runtime, { outputCase, relativeOutput, baseline: JSON.stringify(baseline) });
        const report = JSON.parse(json);
        expect(result.status === 0).toBe(success);
        expect(report.success).toBe(success);
        expect(report.gates.find((gate: { gate: string }) => gate.gate === "Artifact baseline assertions").status).toBe(artifact);
        expect(report.gates.find((gate: { gate: string }) => gate.gate === "Verified regression baseline").status).toBe(verified);
    });

    it.skipIf(skip)("uses a neutral report heading", () => {
        const { text } = run(runtime, { baseline: JSON.stringify(baseline) });
        expect(text.startsWith("Power Platform Operator - Regression Report v3")).toBe(true);
    });

    it.skipIf(skip)("reports JSON write failures without announcing success or leaking paths", () => {
        const { result, text } = run(runtime, { baseline: JSON.stringify(baseline), jsonWriteFails: true });
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain("Cannot write JSON report.");
        expect(result.stdout + text).not.toContain("Reports written to configured directory.");
        expect((result.stdout + result.stderr + text).toLowerCase()).not.toContain(flow);
        expect((result.stdout + result.stderr + text).toLowerCase()).not.toContain(solution);
    });

    it.skipIf(skip)("accepts a verified CRITICAL risk reference", () => {
        const reference = { ...baseline, flow: { ...baseline.flow, risk: "CRITICAL" } };
        const { result, json } = run(runtime, { risk: "CRITICAL", baseline: JSON.stringify(reference) });
        expect(result.status).toBe(0);
        expect(JSON.parse(json).success).toBe(true);
    });

    it.skipIf(skip).each([
        { ...baseline, flow: { ...baseline.flow, connectorCount: 987654321 } },
        { ...baseline, flow: { ...baseline.flow, nodes: 1 } },
        { ...baseline, flow: { ...baseline.flow, edges: 1 } },
        { ...baseline, flow: { ...baseline.flow, risk: "HIGH" } },
        { ...baseline, workspace: { ...baseline.workspace, nodes: 113 } },
        { ...baseline, workspace: { ...baseline.workspace, detailedEdges: 436 } },
        { ...baseline, workspace: { ...baseline.workspace, impactEdges: 241 } },
    ])("rejects a mismatched reference %#", (value) => {
        const { result, json, text } = run(runtime, { baseline: JSON.stringify(value) });
        expect(result.status).not.toBe(0);
        expect(JSON.parse(json).gates.find((gate: { gate: string }) => gate.gate === "Verified regression baseline").status).toBe("FAIL");
        expect(text).toContain("Baseline mismatch");
        for (const content of [result.stdout, result.stderr, text, json]) expect(content).not.toContain("987654321");
    });

    it.skipIf(skip).each([
        "", "{", "null", JSON.stringify({ ...baseline, secret: flow }),
        JSON.stringify({ ...baseline, flow: { ...baseline.flow, connectorCount: -1 } }),
        JSON.stringify({ ...baseline, flow: { ...baseline.flow, nodes: 0.5 } }),
        JSON.stringify({ ...baseline, flow: { ...baseline.flow, nodes: Number.MAX_SAFE_INTEGER + 1 } }),
        JSON.stringify({ ...baseline, flow: { ...baseline.flow, risk: "unknown" } }),
        JSON.stringify({ ...baseline, workspace: { ...baseline.workspace, impactEdges: "240" } }),
        '{"flow":{"connectorCount":2,"connectorCount":2,"nodes":0,"edges":0,"risk":"LOW"},"workspace":{"nodes":112,"detailedEdges":435,"impactEdges":240}}',
        '{"flow":{"connectorCount":2,"connector\\u0043ount":2,"nodes":0,"edges":0,"risk":"LOW"},"workspace":{"nodes":112,"detailedEdges":435,"impactEdges":240}}',
    ])("rejects invalid baseline %# without exposing its contents", (value) => {
        const { result, text, json } = run(runtime, { baseline: value });
        expect(result.status).not.toBe(0);
        expect(JSON.parse(json).gates.find((gate: { gate: string }) => gate.gate === "Verified regression baseline").status).toBe("FAIL");
        expect(text).toContain("Invalid regression baseline");
        for (const content of [result.stdout, result.stderr, text, json]) expect(content.toLowerCase()).not.toContain(flow);
    });

    it.skipIf(skip)("does not disclose identifiers via subcommands, paths, errors or either report", () => {
        for (const options of [{}, { missing: true }]) {
            const { result, text, json } = run(runtime, { ...options, baseline: JSON.stringify(baseline) });
            for (const content of [result.stdout, result.stderr, text, json]) {
                expect(content.toLowerCase()).not.toContain(flow);
                expect(content.toLowerCase()).not.toContain(solution);
            }
        }
    });

    it.skipIf(skip).each([
        { flows: 45 }, { opaque: true }, { equivalent: false }, { differences: true },
        { errors: true }, { cached: 46 }, { refreshed: 1 }, { missing: true },
    ])("rejects a critical invariant violation: %j", (options) => {
        const { result, text, json } = run(runtime, options);
        expect(result.status).not.toBe(0);
        expect(text).toContain("STATUS: FAIL");
        expect(JSON.parse(json).gates.find((gate: { gate: string }) => gate.gate === "Artifact baseline assertions").status).toBe("FAIL");
    });

    it.skipIf(skip)("preserves gate failures while suppressing their output", () => {
        const { result, json, text } = run(runtime, { gateFails: true, baseline: JSON.stringify(baseline) });
        expect(result.status).not.toBe(0);
        expect(JSON.parse(json).gates.find((gate: { gate: string }) => gate.gate === "TypeScript check").status).toBe("FAIL");
        expect(result.stdout).toContain("FAIL: TypeScript check (exit=23; sortie masquée pour confidentialité)");
        expect(text).toContain("sortie masquée pour confidentialité");
        const gate = JSON.parse(json).gates.find((item: { gate: string }) => item.gate === "TypeScript check");
        expect(gate.exitCode).toBe(23);
        expect(gate.assertions).toContain("sortie masquée pour confidentialité");
        expect(result.stdout.toLowerCase()).not.toContain(flow);
        expect(result.stderr.toLowerCase()).not.toContain(flow);
    });

    it.skipIf(skip)("rejects an invalid identifier without echoing it", () => {
        fixture();
        const command = runtime === "bash"
            ? ["scripts/regression-runner.sh"]
            : ["-NoProfile", "-File", "scripts/regression-runner.ps1"];
        const invalid = `${flow}-invalid`;
        const result = spawnSync(runtime, command, {
            cwd: root, encoding: "utf8",
            env: { PATH: process.env.PATH, HOME: root, TEST_FLOW_ID: invalid, SOLUTION_ID: solution },
        });

        expect(result.status).not.toBe(0);
        expect((result.stdout + result.stderr).toLowerCase()).not.toContain(flow);
        expect((result.stdout + result.stderr).toLowerCase()).not.toContain(solution);
    });

    it.skipIf(skip).each([
        { flowId: "", solutionId: solution, message: "Missing TEST_FLOW_ID" },
        { flowId: `${flow}-invalid`, solutionId: solution, message: "Invalid TEST_FLOW_ID" },
        { flowId: flow, solutionId: "", message: "Missing SOLUTION_ID" },
        { flowId: flow, solutionId: `${solution}-invalid`, message: "Invalid SOLUTION_ID" },
    ])("reports the offending field without its value: $message", ({ flowId, solutionId, message }) => {
        fixture();
        const command = runtime === "bash"
            ? ["scripts/regression-runner.sh"]
            : ["-NoProfile", "-File", "scripts/regression-runner.ps1"];
        const result = spawnSync(runtime, command, {
            cwd: root, encoding: "utf8",
            env: { PATH: process.env.PATH, HOME: root, TEST_FLOW_ID: flowId, SOLUTION_ID: solutionId },
        });
        expect(result.status).toBe(2);
        expect(result.stderr).toContain(message);
        expect((result.stdout + result.stderr).toLowerCase()).not.toContain(flow);
        expect((result.stdout + result.stderr).toLowerCase()).not.toContain(solution);
    });

    it("routes both runners through the shared baseline CLI", () => {
        for (const path of ["scripts/regression-runner.sh", "scripts/regression-runner.ps1"]) {
            expect(readFileSync(path, "utf8")).toContain("src/lib/core/regression-baseline-cli.ts");
        }
    });

    it("uses the same neutral heading in both runners", () => {
        for (const path of ["scripts/regression-runner.sh", "scripts/regression-runner.ps1"]) {
            expect(readFileSync(path, "utf8")).toContain("Power Platform Operator - Regression Report v3");
            expect(readFileSync(path, "utf8")).not.toContain("Internal Organization Power Platform Operator");
        }
    });
});
