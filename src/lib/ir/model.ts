export type SupportLevel = "native" | "recognized" | "opaque";
export type Risk = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type IREdgeKind = "control" | "contains" | "data";
export type ResourceEffectKind = "READS" | "WRITES" | "DELETES" | "CALLS" | "USES" | "TRIGGERS_ON";
export type ReferenceKind = "ACTION_BODY" | "ACTION_OUTPUT" | "VARIABLE" | "PARAMETER" | "LOOP_ITEM" | "TRIGGER";
export interface ExpressionReference {
    kind: ReferenceKind;
    target: string;
    expression: string;
}
export interface ResourceEffect {
    kind: ResourceEffectKind;
    resourceType: string;
    resourceId?: string;
    resourceName?: string;
    details?: Record<string, unknown>;
}
export interface ConnectorMetadata {
    referenceName?: string;
    apiId?: string;
    connectorName?: string;
    operationId?: string;
}
export interface IRNode<TConfig extends Record<string, unknown> = Record<string, unknown>> {
    id: string;
    brick: string;
    label: string;
    support: SupportLevel;
    risk: Risk;
    config: TConfig;
    connector?: ConnectorMetadata;
    effects?: ResourceEffect[];
    references?: ExpressionReference[];
    source?: unknown;
}
export interface IREdge {
    from: string;
    to: string;
    kind: IREdgeKind;
    statuses?: string[];
    referenceKind?: ReferenceKind;
    branch?: string;
}
export interface OperatorIRMetadata {
    sourceId: string;
    name: string;
}
export interface OperatorIR {
    version: 1;
    kind: "workflow";
    metadata: OperatorIRMetadata;
    nodes: IRNode[];
    edges: IREdge[];
    warnings: string[];
    risk: Risk;
    /** Connexions déclarées : nom de référence API -> référence de connexion de solution (logical name). */
    connections?: Record<string, string>;
}