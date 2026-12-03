import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Risk } from "../ir/model.js";
import { parseFlowId, parseSolutionId } from "./identifiers.js";
import { getOutputDirectory } from "./output-directory.js";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasKeys(value: JsonObject, keys: string[]): boolean {
    return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isRisk(value: unknown): value is Risk {
    return value === "LOW" || value === "MEDIUM" || value === "HIGH" || value === "CRITICAL";
}

function rejectDuplicateKeys(raw: string): void {
    const stack: (Set<string> | null)[] = [];
    for (let i = 0; i < raw.length; i++) {
        if (raw[i] === "{") stack.push(new Set());
        else if (raw[i] === "[") stack.push(null);
        else if (raw[i] === "}" || raw[i] === "]") stack.pop();
        else if (raw[i] === '"') {
            const start = i++;
            while (raw[i] !== '"') {
                if (raw[i] === "\\") i++;
                i++;
            }
            if (/^\s*:/.test(raw.slice(i + 1))) {
                const key: unknown = JSON.parse(raw.slice(start, i + 1));
                const keys = stack[stack.length - 1];
                if (typeof key !== "string" || !keys || keys.has(key)) throw new Error();
                keys.add(key);
            }
        }
    }
}

function parseBaseline(raw: string) {
    const value: unknown = JSON.parse(raw);
    rejectDuplicateKeys(raw);
    if (!isObject(value) || !hasKeys(value, ["flow", "workspace"]) ||
        !isObject(value.flow) || !hasKeys(value.flow, ["connectorCount", "nodes", "edges", "risk"]) ||
        !isObject(value.workspace) || !hasKeys(value.workspace, ["nodes", "detailedEdges", "impactEdges"]) ||
        !isCount(value.flow.connectorCount) || !isCount(value.flow.nodes) ||
        !isCount(value.flow.edges) || !isRisk(value.flow.risk) ||
        !isCount(value.workspace.nodes) || !isCount(value.workspace.detailedEdges) ||
        !isCount(value.workspace.impactEdges)) throw new Error();

    return {
        flow: {
            connectorCount: value.flow.connectorCount,
            nodes: value.flow.nodes,
            edges: value.flow.edges,
            risk: value.flow.risk,
        },
        workspace: {
            nodes: value.workspace.nodes,
            detailedEdges: value.workspace.detailedEdges,
            impactEdges: value.workspace.impactEdges,
        },
    };
}

function readArtifact(path: string): unknown {
    return JSON.parse(readFileSync(path, "utf8"));
}

function main(): void {
    const raw = process.env.REGRESSION_BASELINE_JSON;
    if (raw === undefined) {
        console.log("MISSING: REGRESSION_BASELINE_JSON is not set.");
        process.exitCode = 3;
        return;
    }

    let baseline: ReturnType<typeof parseBaseline>;
    try {
        baseline = parseBaseline(raw);
    } catch {
        console.log("FAIL: Invalid regression baseline.");
        process.exitCode = 1;
        return;
    }

    try {
        const flowId = parseFlowId(process.env.FLOW_ID ?? "");
        const solutionId = parseSolutionId(process.env.SOLUTION_ID ?? "");
        const outputDirectory = getOutputDirectory();
        const connector = readArtifact(join(outputDirectory, "connectors", `${flowId}.json`));
        const ir = readArtifact(join(outputDirectory, "ir", `${flowId}.json`));
        const workspace = readArtifact(join(outputDirectory, "workspace-index", solutionId, "index.json"));
        if (!isObject(connector) || !isObject(ir) || !isObject(workspace) || !isObject(workspace.summary)) {
            throw new Error();
        }
        const checks: [string, boolean][] = [
            ["flow.connectorCount", connector.count === baseline.flow.connectorCount],
            ["flow.nodes", Array.isArray(ir.nodes) && ir.nodes.length === baseline.flow.nodes],
            ["flow.edges", Array.isArray(ir.edges) && ir.edges.length === baseline.flow.edges],
            ["flow.risk", ir.risk === baseline.flow.risk],
            ["workspace.nodes", workspace.summary.nodes === baseline.workspace.nodes],
            ["workspace.detailedEdges", workspace.summary.detailedEdges === baseline.workspace.detailedEdges],
            ["workspace.impactEdges", workspace.summary.impactEdges === baseline.workspace.impactEdges],
        ];
        const failed = checks.find(([, passed]) => !passed);
        if (failed) {
            console.log(`FAIL: Baseline mismatch: ${failed[0]}.`);
            process.exitCode = 1;
            return;
        }
        console.log("PASS: verified regression baseline matches artifacts.");
    } catch {
        console.log("FAIL: Baseline artifacts missing or invalid.");
        process.exitCode = 1;
    }
}

main();
