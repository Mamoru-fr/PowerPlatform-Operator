export type SnapshotKind = "MANUAL" | "BEFORE_HOLD" | "HELD" | "BEFORE_RESTORE" | "BEFORE_WRITE" | "DESIGNER_SAVE" | "BASELINE";
export interface SnapshotManifest {
    version: 1;
    id: string;
    createdAt: string;
    flowId: string;
    flowName: string;
    kind: SnapshotKind;
    description: string;
    operatorVersion: string;
    etag?: string;
    hash: string;
    clientdataFile: string;
    parentSnapshotId?: string;
    operationId?: string;
    summary: SnapshotSemanticSummary;
}
export interface SnapshotSemanticSummary {
    nodes: number;
    controlEdges: number;
    containmentEdges: number;
    byBrick: Record<string, number>;
    actions: Array<{
        id: string;
        brick: string;
    }>;
}
export interface SnapshotDiff {
    fromSnapshotId: string;
    toSnapshotId: string;
    rawHashChanged: boolean;
    semanticEquivalent: boolean;
    semanticDifferences: string[];
    added: Array<{
        id: string;
        brick: string;
    }>;
    removed: Array<{
        id: string;
        brick: string;
    }>;
    changed: Array<{
        id: string;
        fromBrick: string;
        toBrick: string;
    }>;
    description: string;
}