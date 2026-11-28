export type FlowRecord = {
    workflowid: string;
    name: string;
    statecode: number;
    statuscode: number;
    modifiedon: string;
    clientdata: string;
    "@odata.etag"?: string;
};
export type FlowRoot = {
    properties: {
        connectionReferences: Record<string, unknown>;
        definition: {
            triggers: Record<string, unknown>;
            actions: Record<string, any>;
            outputs?: Record<string, unknown>;
        };
    };
    schemaVersion?: string;
};
export const parseFlow = (clientdata: string): FlowRoot => JSON.parse(clientdata) as FlowRoot;