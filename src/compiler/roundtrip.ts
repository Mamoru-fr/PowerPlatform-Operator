import type { OperatorIR } from "../ir/model.js";
import { importFlowToIR } from "../ir/importer.js";
import { compileIR } from "./build.js";
import { buildActionNameMap, powerAutomateName, rewriteActionReferences, } from "./names.js";
import type { RoundtripReport, SemanticComparison, SemanticProjection, } from "./model.js";
function normalizeConfig(brick: string, config: Record<string, unknown>): Record<string, unknown> {
    const normalized = { ...config };
    delete normalized.powerAutomateType;
    delete normalized.parentId;
    delete normalized.container;
    delete normalized.operationId;
    if (brick === "control.switch") {
        delete normalized.cases;
    }
    if (brick === "core.manualTrigger") {
        delete normalized.kind;
        const defaults = {
            schema: {
                type: "object",
                properties: {},
                required: [],
            },
        };
        if (JSON.stringify(normalized.inputs) === JSON.stringify(defaults)) {
            delete normalized.inputs;
        }
    }
    return normalized;
}
/**
 * Canonical semantic identity used only for compiler comparison.
 *
 * Power Automate persists normalized action names, while Operator IR keeps
 * author-friendly identifiers. Both representations must compare through the
 * same naming boundary instead of leaking backend naming into the IR model.
 */
function canonicalNodeId(id: string): string {
    if (id.startsWith("trigger:")) {
        return "trigger";
    }
    const logicalId = id.startsWith("actions/")
        ? id.split("/").at(-1) ?? id
        : id;
    return powerAutomateName(logicalId);
}
/**
 * Canonicalizes both node identities and named action references.
 *
 * Example:
 *   Operator IR:    @items('Process-items')
 *   Power Automate: @items('Process_items')
 *
 * These are the same semantic reference once the persistence naming adapter
 * is applied. The comparison must reuse the production reference rewriter,
 * not maintain a second round-trip-only implementation.
 */
export function projectIR(ir: OperatorIR): SemanticProjection {
    const names = buildActionNameMap(ir);
    return {
        nodes: ir.nodes
            .map((node) => ({
            id: canonicalNodeId(node.id),
            brick: node.brick,
            config: normalizeConfig(node.brick, rewriteActionReferences(node.config, names)),
        }))
            .sort((left, right) => left.id.localeCompare(right.id)),
        controlEdges: ir.edges
            .filter((edge) => edge.kind === "control")
            .map((edge) => ({
            from: canonicalNodeId(edge.from),
            to: canonicalNodeId(edge.to),
            statuses: edge.statuses ?? [],
        }))
            .sort((left, right) => `${left.from}|${left.to}`.localeCompare(`${right.from}|${right.to}`)),
        containmentEdges: ir.edges
            .filter((edge) => edge.kind === "contains")
            .map((edge) => ({
            from: canonicalNodeId(edge.from),
            to: canonicalNodeId(edge.to),
            branch: edge.branch ?? "",
        }))
            .sort((left, right) => `${left.from}|${left.to}|${left.branch}`.localeCompare(`${right.from}|${right.to}|${right.branch}`)),
    };
}
function comparableControls(projection: SemanticProjection) {
    return projection.controlEdges.filter((edge) => edge.from !== "trigger");
}
export function compareSemanticIR(sourceIR: OperatorIR, reconstructedIR: OperatorIR): SemanticComparison {
    const source = projectIR(sourceIR);
    const reconstructed = projectIR(reconstructedIR);
    const differences: string[] = [];
    if (JSON.stringify(source.nodes) !== JSON.stringify(reconstructed.nodes)) {
        differences.push("Node/brick/config projection differs after round-trip.");
    }
    if (JSON.stringify(comparableControls(source)) !==
        JSON.stringify(comparableControls(reconstructed))) {
        differences.push("Control dependency projection differs after round-trip.");
    }
    if (JSON.stringify(source.containmentEdges) !==
        JSON.stringify(reconstructed.containmentEdges)) {
        differences.push("Container branch projection differs after round-trip.");
    }
    return {
        equivalent: differences.length === 0,
        source,
        reconstructed,
        differences,
    };
}
export function roundtripIR(ir: OperatorIR): RoundtripReport {
    const compiled = compileIR(ir);
    const reimported = importFlowToIR(ir.metadata.sourceId, ir.metadata.name, compiled.clientdata);
    return {
        ...compareSemanticIR(ir, reimported),
        compiled,
        reimported,
    };
}