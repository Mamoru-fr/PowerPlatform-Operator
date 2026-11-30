import { recognizeConnector } from "./registry.js";
import { indexFlowSource } from "../power-automate/source-index.js";
import { getOpenApiConnectionInputs, } from "../power-automate/guards.js";
import type { ConnectorRecognition } from "./model.js";
import type { PowerAutomateHost } from "../power-automate/model.js";
export interface ConnectorInspection {
    path: string;
    type: string;
    recognized: ConnectorRecognition | null;
    host: PowerAutomateHost;
    parameterKeys: string[];
}
export interface ConnectorInspectionReport {
    count: number;
    connectors: ConnectorInspection[];
}
export function inspectConnectors(clientdata: string): ConnectorInspectionReport {
    const indexed = indexFlowSource(clientdata);
    const connectionReferences = indexed.root.properties.connectionReferences;
    const connectors: ConnectorInspection[] = [];
    for (const sourceNode of indexed.map.values()) {
        const inputs = getOpenApiConnectionInputs(sourceNode.value);
        if (!inputs) {
            continue;
        }
        connectors.push({
            path: sourceNode.path,
            type: sourceNode.value.type,
            recognized: recognizeConnector(sourceNode.value, connectionReferences),
            host: inputs.host,
            parameterKeys: Object.keys(inputs.parameters),
        });
    }
    return {
        count: connectors.length,
        connectors,
    };
}