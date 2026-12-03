import type { IndexedEdge, WorkspaceIndex } from "./model.js";
import { classifyFlowNode, createFlowClassifier } from "./categories.js";

export interface ImpactOptions {
    /** Include sites coming from TEST flows (default: excluded from business impact). */
    includeTestFlows?: boolean;
}

export function inspectImpact(index: WorkspaceIndex, query: string, type?: string, options?: ImpactOptions) {
    const categoryOf = createFlowClassifier();
    const normalized = query.toLowerCase();
    const candidates = index.nodes.filter(node => (!type || node.type === type) && (node.canonicalId.toLowerCase() === normalized || node.id.toLowerCase() === normalized || node.name?.toLowerCase() === normalized || node.aliases.some(alias => alias.toLowerCase() === normalized))).map(node => classifyFlowNode(node, categoryOf));
    if (!candidates.length)
        return { found: false, query, type, candidates: [] };
    const ids = new Set(candidates.map(node => node.canonicalId));
    const includeTests = options?.includeTestFlows === true;
    const dropTestSites = (edge: IndexedEdge): IndexedEdge | null => {
        if (includeTests)
            return edge;
        const kept = edge.sites.filter(site => categoryOf(site.flowId) !== "TEST");
        if (kept.length === edge.sites.length)
            return edge;
        if (kept.length === 0)
            return null;
        return { ...edge, occurrences: kept.length, sites: kept };
    };
    const incomingAll = index.impactEdges.filter(edge => ids.has(edge.to));
    const outgoingAll = index.impactEdges.filter(edge => ids.has(edge.from));
    const incoming = incomingAll.map(dropTestSites).filter((edge): edge is IndexedEdge => edge !== null);
    const outgoing = outgoingAll.map(dropTestSites).filter((edge): edge is IndexedEdge => edge !== null);
    const testSitesExcluded = [...incomingAll, ...outgoingAll]
        .flatMap(edge => edge.sites)
        .filter(site => categoryOf(site.flowId) === "TEST");
    const group = (edges: IndexedEdge[]) => Object.fromEntries([...new Set(edges.map(edge => edge.kind))].map(kind => [kind, { relations: edges.filter(edge => edge.kind === kind).length, occurrences: edges.filter(edge => edge.kind === kind).reduce((sum, edge) => sum + edge.occurrences, 0), flows: [...new Set(edges.filter(edge => edge.kind === kind).flatMap(edge => edge.sites.map(site => site.flowName)))] }]));
    const writers = incoming.filter(edge => ["WRITES", "DELETES", "TRIGGERS_ON"].includes(edge.kind)).reduce((sum, edge) => sum + edge.occurrences, 0);
    return { found: true, query, type, resources: candidates, incoming: group(incoming), outgoing: group(outgoing), riskSurface: writers > 0 ? "HIGH" : incoming.length ? "MEDIUM" : "LOW", sites: [...incoming, ...outgoing].flatMap(edge => edge.sites), excludedTestSites: testSitesExcluded.length > 0 ? testSitesExcluded : undefined };
}
