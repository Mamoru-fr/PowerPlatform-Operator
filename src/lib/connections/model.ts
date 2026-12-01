export interface ConnectionReferenceInfo {
    referenceName: string;
    apiId: string;
    connector: string;
    source: string;
    usedBy: number;
    operationIds: string[];
    rawReference: Record<string, unknown>;
}
export interface ConnectionInspectionResult {
    flowId: string;
    flowName: string;
    references: ConnectionReferenceInfo[];
    dataverse: ConnectionReferenceInfo[];
}