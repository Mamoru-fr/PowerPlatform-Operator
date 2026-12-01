import type { ExpressionReference, IREdge, IRNode, OperatorIR, Risk } from "./model.js";
import { buildFlowGraph } from "./graph.js";
import { findBrick } from "../bricks/sdk.js";
import { recognizeConnector } from "../bricks/connectors.js";
import { importNativeConfig } from "../bricks/config.js";
import { indexFlowSource } from "../power-automate/source-index.js";
import { analyzeReferences } from "../expressions/references.js";
import { isCurrentIterationTarget, normalizeIterationTarget } from "../expressions/iteration-context.js";
const rank: Record<Risk, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
function resolveCurrentLoop(node: IRNode, nodes: Map<string, IRNode>): string | undefined {
    let parent = typeof node.config.parentId === "string" ? node.config.parentId : undefined;
    while (parent) {
        const candidate = nodes.get(parent);
        if (!candidate)
            return undefined;
        if (candidate.brick === "control.foreach")
            return candidate.id;
        parent = typeof candidate.config.parentId === "string" ? candidate.config.parentId : undefined;
    }
    return undefined;
}
function resolveLoopReferences(nodes: IRNode[]): void {
    const byId = new Map(nodes.map(node => [node.id, node]));
    const labels = new Map(nodes.filter(node => node.brick === "control.foreach").map(node => [node.label, node.id]));
    for (const node of nodes) {
        node.references = (node.references ?? []).map((reference): ExpressionReference => {
            if (reference.kind !== "LOOP_ITEM")
                return reference;
            const target = normalizeIterationTarget(reference.target);
            if (isCurrentIterationTarget(target)) {
                const loop = resolveCurrentLoop(node, byId);
                return loop ? { ...reference, target: loop } : { ...reference, target };
            }
            return { ...reference, target: labels.get(target) ?? target };
        });
    }
}
export function importFlowToIR(id: string, name: string, clientdata: string): OperatorIR {
    const graph = buildFlowGraph(clientdata);
    const indexed = indexFlowSource(clientdata);
    const refs = indexed.root.properties.connectionReferences as Record<string, unknown>;
    // Les connexions existantes du flow live : nom de référence API ->
    // référence de connexion de solution (ou id de connexion brute).
    const connections: Record<string, string> = {};
    for (const [referenceName, reference] of Object.entries(refs ?? {})) {
        const connection = (reference as { connection?: { connectionReferenceLogicalName?: unknown; id?: unknown } }).connection;
        const logical = typeof connection?.connectionReferenceLogicalName === "string" ? connection.connectionReferenceLogicalName : undefined;
        const rawId = typeof connection?.id === "string" ? connection.id : undefined;
        if (logical) connections[referenceName] = logical;
        else if (rawId) connections[referenceName] = rawId;
    }
    const nodes: IRNode[] = graph.nodes.map(node => {
        const source = indexed.map.get(node.path)?.value;
        const connector = source ? recognizeConnector(source, refs) : null;
        if (connector)
            return { id: node.id, label: node.label, ...connector, references: analyzeReferences(connector.config), source: { path: node.path, type: node.type } };
        const brick = findBrick(node.type);
        if (!brick)
            return { id: node.id, brick: "powerautomate.opaque", label: node.label, support: "opaque", risk: "HIGH", config: { powerAutomateType: node.type, parentId: node.parentId, container: node.container }, references: analyzeReferences(source), source: { path: node.path, raw: source } };
        const config = { ...importNativeConfig(node.type, source), powerAutomateType: node.type, parentId: node.parentId, container: node.container };
        const childWorkflowId = (config as Record<string, unknown>)["workflowId"];
        const effects = node.type === "Workflow" && typeof childWorkflowId === "string"
            ? [{ kind: "CALLS" as const, resourceType: "powerautomate.flow", resourceId: childWorkflowId }]
            : [];
        return { id: node.id, brick: brick.id, label: node.label, support: brick.support, risk: brick.risk, config, effects, references: analyzeReferences(config), source: { path: node.path } };
    });
    resolveLoopReferences(nodes);
    const edges: IREdge[] = graph.edges.map(edge => ({ from: edge.from, to: edge.to, kind: edge.kind === "contains" ? "contains" : "control", statuses: edge.statuses, ...(edge.branch ? { branch: edge.branch } : {}) }));
    const actionByLabel = new Map(nodes.map(node => [node.label, node.id]));
    for (const node of nodes)
        for (const reference of node.references ?? []) {
            if (!["ACTION_BODY", "ACTION_OUTPUT"].includes(reference.kind))
                continue;
            const from = actionByLabel.get(reference.target);
            if (from && !edges.some(edge => edge.kind === "data" && edge.from === from && edge.to === node.id))
                edges.push({ from, to: node.id, kind: "data", referenceKind: reference.kind });
        }
    const risk = nodes.reduce<Risk>((current, node) => rank[node.risk] > rank[current] ? node.risk : current, "LOW");
    return { version: 1, kind: "workflow", metadata: { sourceId: id, name }, connections: Object.keys(connections).length > 0 ? connections : undefined, nodes, edges, warnings: graph.warnings, risk };
}