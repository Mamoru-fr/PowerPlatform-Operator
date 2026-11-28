import type { OperatorIR } from "./model.js";
export function validateIR(ir: OperatorIR) {
    const ids = new Set(ir.nodes.map(node => node.id));
    const errors: string[] = [];
    for (const edge of ir.edges)
        if (!ids.has(edge.from) || !ids.has(edge.to))
            errors.push(`Invalid edge ${edge.from} -> ${edge.to}`);
    return { valid: errors.length === 0, errors, warnings: ir.warnings, stats: { nodes: ir.nodes.length, edges: ir.edges.length, controlEdges: ir.edges.filter(edge => edge.kind === "control").length, containmentEdges: ir.edges.filter(edge => edge.kind === "contains").length, dataEdges: ir.edges.filter(edge => edge.kind === "data").length, native: ir.nodes.filter(node => node.support === "native").length, recognized: ir.nodes.filter(node => node.support === "recognized").length, opaque: ir.nodes.filter(node => node.support === "opaque").length }, risk: ir.risk, connectors: { specialized: ir.nodes.filter(node => Boolean(node.connector) && node.brick !== "microsoft.openApiConnection").length, generic: ir.nodes.filter(node => node.brick === "microsoft.openApiConnection").length }, effects: ir.nodes.reduce((sum, node) => sum + (node.effects?.length ?? 0), 0), references: ir.nodes.reduce((sum, node) => sum + (node.references?.length ?? 0), 0) };
}