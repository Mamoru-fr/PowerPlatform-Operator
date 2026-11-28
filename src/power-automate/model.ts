export type FlowRunStatus = "Fired" | "Succeeded" | "Failed" | "Skipped" | "TimedOut" | "Cancelled";
export interface PowerAutomateHost {
    apiId?: string;
    connectionName?: string;
    connectionReferenceName?: string;
    operationId?: string;
    workflowReferenceName?: string;
}
export interface PowerAutomateMetadata {
    operationMetadataId?: string;
    [key: string]: unknown;
}
export interface PowerAutomateAction {
    type: string;
    kind?: string;
    inputs?: unknown;
    expression?: unknown;
    foreach?: unknown;
    limit?: unknown;
    runAfter?: Record<string, FlowRunStatus[]>;
    metadata?: PowerAutomateMetadata;
    [key: string]: unknown;
    actions?: Record<string, PowerAutomateAction>;
    else?: {
        actions?: Record<string, PowerAutomateAction>;
    };
    cases?: Record<string, {
        case?: unknown;
        actions?: Record<string, PowerAutomateAction>;
    }>;
    default?: {
        actions?: Record<string, PowerAutomateAction>;
    };
}
export interface PowerAutomateDefinition {
    $schema: string;
    contentVersion: string;
    parameters: Record<string, unknown>;
    triggers: Record<string, PowerAutomateAction>;
    actions: Record<string, PowerAutomateAction>;
    outputs: Record<string, unknown>;
}
export interface PowerAutomateClientData {
    properties: {
        connectionReferences: Record<string, unknown>;
        definition: PowerAutomateDefinition;
    };
    schemaVersion: string;
}