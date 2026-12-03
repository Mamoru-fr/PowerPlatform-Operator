import type { FlowCategory } from "./categories.js";

export type IndexedNode = {
    id: string;
    type: string;
    name?: string;
    canonicalId: string;
    aliases: string[];
    category?: FlowCategory | "BUSINESS";
};
export type IndexedEdge = {
    from: string;
    to: string;
    kind: string;
    occurrences: number;
    sites: {
        flowId: string;
        flowName: string;
        nodeId?: string;
        brick?: string;
    }[];
};
export type FlowFragment = {
    flowId: string;
    flowName: string;
    etag?: string;
    modifiedOn?: string;
    /** BUSINESS is accepted only for reading legacy caches; always reclassify. */
    category?: FlowCategory | "BUSINESS";
    nodes: IndexedNode[];
    edges: IndexedEdge[];
    risk: string;
};
export type WorkspaceIndex = {
    version: 1;
    solutionId: string;
    generatedAt: string;
    nodes: IndexedNode[];
    detailedEdges: IndexedEdge[];
    impactEdges: IndexedEdge[];
    flows: Record<string, FlowFragment>;
    errors: {
        flowId: string;
        message: string;
    }[];
    summary: {
        flows: number;
        nodes: number;
        detailedEdges: number;
        impactEdges: number;
        cachedFlows: number;
        refreshedFlows: number;
        byKind: Record<string, number>;
        byType: Record<string, number>;
    };
};
