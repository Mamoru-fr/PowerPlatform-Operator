import type { OperatorIR, ResourceEffect } from "../ir/model.js";
export type WorkspaceNode = {
    id: string;
    type: string;
    name?: string;
};
export type WorkspaceEdge = {
    from: string;
    to: string;
    kind: ResourceEffect["kind"];
    details?: Record<string, unknown>;
};
export function buildWorkspaceGraph(ir: OperatorIR) {
    const flowId = `flow:${ir.metadata.sourceId}`;
    const nodes = new Map<string, WorkspaceNode>([[flowId, { id: flowId, type: "flow", name: ir.metadata.name }]]);
    const edges: WorkspaceEdge[] = [];
    const add = (target: string, type: string, name: string | undefined, kind: ResourceEffect["kind"], details?: Record<string, unknown>) => {
        nodes.set(target, { id: target, type, name });
        if (!edges.some(edge => edge.from === flowId && edge.to === target && edge.kind === kind && JSON.stringify(edge.details) === JSON.stringify(details)))
            edges.push({ from: flowId, to: target, kind, details });
    };
    for (const node of ir.nodes) {
        for (const effect of node.effects ?? []) {
            const target = `${effect.resourceType}:${effect.resourceId ?? effect.resourceName ?? "unknown"}`;
            add(target, effect.resourceType, effect.resourceName, effect.kind, { nodeId: node.id, brick: node.brick, ...effect.details });
        }
        for (const reference of node.references ?? []) {
            if (reference.kind === "PARAMETER")
                add(`environment.variable:${reference.target}`, "environment.variable", reference.target, "USES", { nodeId: node.id, referenceKind: reference.kind });
            if (reference.kind === "VARIABLE")
                add(`workflow.variable:${reference.target}`, "workflow.variable", reference.target, "USES", { nodeId: node.id, referenceKind: reference.kind });
        }
    }
    return { version: 2, nodes: [...nodes.values()], edges, summary: { nodes: nodes.size, edges: edges.length, byKind: Object.fromEntries([...new Set(edges.map(edge => edge.kind))].map(kind => [kind, edges.filter(edge => edge.kind === kind).length])), resourceTypes: Object.fromEntries([...new Set([...nodes.values()].map(node => node.type))].map(type => [type, [...nodes.values()].filter(node => node.type === type).length])) } };
}