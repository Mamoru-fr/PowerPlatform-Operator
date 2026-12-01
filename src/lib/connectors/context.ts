import { importConnectorConfig } from "../bricks/config.js";
import { isRecord } from "../power-automate/guards.js";
import type { PowerAutomateAction } from "../power-automate/model.js";
import { getOpenApiConnectionInputs, } from "../power-automate/guards.js";
import type { ConnectorFamily, ConnectorRecognition, ConnectorRecognitionContext, } from "./model.js";
function asString(value: unknown): string {
    return typeof value === "string" ? value : "";
}
function resolveFamily(apiId: string, referenceName: string): ConnectorFamily {
    const signature = `${apiId} ${referenceName}`.toLowerCase();
    // AI Builder AVANT dataverse : son apiId est ProcessSimple mais il partage
    // la connexion Dataverse (connectionName shared_commondataserviceforapps).
    if (signature.includes("aibuilder")) {
        return "aibuilder";
    }
    if (signature.includes("commondataserviceforapps") ||
        signature.includes("dataverse")) {
        return "dataverse";
    }
    if (signature.includes("sharepointonline") ||
        signature.includes("sharepoint")) {
        return "sharepoint";
    }
    if (signature.includes("teams")) {
        return "teams";
    }
    if (signature.includes("office365") ||
        signature.includes("outlook")) {
        return "outlook";
    }
    return "microsoft";
}
function readReferenceApiId(connectionReferences: Record<string, unknown>, referenceName: string): string {
    const reference = connectionReferences[referenceName];
    if (!isRecord(reference)) {
        return "";
    }
    if (typeof reference.apiId === "string") {
        return reference.apiId;
    }
    if (isRecord(reference.api) &&
        typeof reference.api.id === "string") {
        return reference.api.id;
    }
    return "";
}
export function createRecognitionContext(action: PowerAutomateAction, connectionReferences: Record<string, unknown>): ConnectorRecognitionContext | null {
    const inputs = getOpenApiConnectionInputs(action);
    if (!inputs) {
        return null;
    }
    const referenceName = asString(inputs.host.connectionName ??
        inputs.host.connectionReferenceName);
    const operationId = asString(inputs.host.operationId);
    const apiId = asString(inputs.host.apiId) ||
        readReferenceApiId(connectionReferences, referenceName);
    return {
        action,
        host: inputs.host,
        parameters: inputs.parameters,
        connectionReferences,
        referenceName,
        operationId,
        apiId,
        family: resolveFamily(apiId, referenceName),
    };
}
export function createBaseRecognition(context: ConnectorRecognitionContext): Pick<ConnectorRecognition, "connector" | "config"> {
    return {
        connector: {
            referenceName: context.referenceName,
            apiId: context.apiId,
            connectorName: context.family,
            operationId: context.operationId,
        },
        config: {
            ...importConnectorConfig(context.operationId, context.parameters),
            // Familles à config sémantique dédiée (le compilateur reconstruit
            // host+parameters) : pas de host/parameters bruts dans la config.
            ...(context.family === "dataverse" || context.family === "aibuilder" ? {} : {
                host: structuredClone(context.host),
                parameters: structuredClone(context.parameters),
                ...(context.action.runtimeConfiguration !== undefined ? { runtimeConfiguration: structuredClone(context.action.runtimeConfiguration) } : {}),
                ...(context.action.recurrence !== undefined ? { recurrence: structuredClone(context.action.recurrence) } : {}),
                ...(context.action.splitOn !== undefined ? { splitOn: context.action.splitOn } : {}),
            }),
        },
    };
}
export function getTableName(parameters: Record<string, unknown>): string {
    return asString(parameters.entityName ??
        parameters.tableName ??
        parameters.table ??
        parameters["subscriptionRequest/entityname"]);
}