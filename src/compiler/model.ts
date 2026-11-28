import type { OperatorIR } from "../ir/model.js";
import type { PowerAutomateClientData, PowerAutomateDefinition } from "../power-automate/model.js";
export type CompileIssueLevel = "error" | "warning";
export interface CompileIssue {
    level: CompileIssueLevel;
    code: string;
    message: string;
    nodeId?: string;
}
export interface CompileValidation {
    valid: boolean;
    issues: CompileIssue[];
    supportedNodes: number;
    unsupportedNodes: number;
}
export interface CompileReport {
    validation: CompileValidation;
    nodeCount: number;
    controlEdgeCount: number;
    generatedAt: string;
}
export interface CompileArtifact {
    version: 1;
    source: {
        name: string;
        sourceId: string;
    };
    clientdata: string;
    clientDataObject: PowerAutomateClientData;
    definition: PowerAutomateDefinition;
    report: CompileReport;
}
export interface SemanticNodeProjection {
    id: string;
    brick: string;
    config: unknown;
}
export interface SemanticControlEdgeProjection {
    from: string;
    to: string;
    statuses: string[];
}
export interface SemanticContainmentEdgeProjection {
    from: string;
    to: string;
    branch: string;
}
export interface SemanticProjection {
    nodes: SemanticNodeProjection[];
    controlEdges: SemanticControlEdgeProjection[];
    containmentEdges: SemanticContainmentEdgeProjection[];
}
export interface SemanticComparison {
    equivalent: boolean;
    source: SemanticProjection;
    reconstructed: SemanticProjection;
    differences: string[];
}
export interface RoundtripReport extends SemanticComparison {
    compiled: CompileArtifact;
    reimported: OperatorIR;
}