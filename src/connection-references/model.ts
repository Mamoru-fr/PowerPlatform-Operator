export interface ConnectionReferenceBinding {
    logicalName: string;
    connectorId?: string;
    connectionId?: string;
    solutionId?: string;
    isManaged?: boolean;
    promptingBehavior?: number;
    hasConnectionParametersConfig: boolean;
    hasConnectionParameterSetConfig: boolean;
}
export interface ConnectionReferenceResource {
    id: string;
    logicalName: string;
    displayName?: string;
    connectorId?: string;
    connectionId?: string;
    solutionId?: string;
    isManaged?: boolean;
    stateCode?: number;
    statusCode?: number;
    promptingBehavior?: number;
    connectionParametersConfig?: unknown;
    connectionParameterSetConfig?: unknown;
    etag?: string;
}
export interface ConnectionReferenceInspection {
    environment: string;
    logicalName: string;
    count: number;
    resource: ConnectionReferenceResource;
    binding: ConnectionReferenceBinding;
    availableAttributes: string[];
}