import type { IndexedEdge, WorkspaceIndex } from "./model.js";
export function inspectImpact(index: WorkspaceIndex, query: string, type?: string) {
    const normalized = query.toLowerCase();
    const candidates = index.nodes.filter(node => (!type || node.type === type) && (node.canonicalId.toLowerCase() === normalized || node.id.toLowerCase() === normalized || node.name?.toLowerCase() === normalized || node.aliases.some(alias => alias.toLowerCase() === normalized)));
    if (!candidates.length)
        return { found: false, query, type, candidates: [] };
    const ids = new Set(candidates.map(node => node.canonicalId));
    const incoming = index.impactEdges.filter(edge => ids.has(edge.to));
    const outgoing = index.impactEdges.filter(edge => ids.has(edge.from));
    const group = (edges: IndexedEdge[]) => Object.fromEntries([...new Set(edges.map(edge => edge.kind))].map(kind => [kind, { relations: edges.filter(edge => edge.kind === kind).length, occurrences: edges.filter(edge => edge.kind === kind).reduce((sum, edge) => sum + edge.occurrences, 0), flows: [...new Set(edges.filter(edge => edge.kind === kind).flatMap(edge => edge.sites.map(site => site.flowName)))] }]));
    const writers = incoming.filter(edge => ["WRITES", "DELETES", "TRIGGERS_ON"].includes(edge.kind)).reduce((sum, edge) => sum + edge.occurrences, 0);
    return { found: true, resources: candidates, incoming: group(incoming), outgoing: group(outgoing), riskSurface: writers > 0 ? "HIGH" : incoming.length ? "MEDIUM" : "LOW", sites: [...incoming, ...outgoing].flatMap(edge => edge.sites) };
}