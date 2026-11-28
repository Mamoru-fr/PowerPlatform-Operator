import type { IRNode } from "../../ir/model.js";
import type { PowerAutomateAction, PowerAutomateHost, } from "../../power-automate/model.js";
import type { DataverseCreateRowConfig, DataverseGetRowConfig, DataverseListRowsConfig, DataverseRowChangedTriggerConfig, DataverseUpdateRowConfig, } from "./types.js";
export const DATAVERSE_API_ID = "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps";
export const DEFAULT_DATAVERSE_REFERENCE = "shared_commondataserviceforapps";
export interface DataverseCompileContext {
    connectionReferenceName: string;
    hostTemplate?: PowerAutomateHost;
}
function createHost(operationId: string, context: DataverseCompileContext): PowerAutomateHost {
    if (context.hostTemplate) {
        return {
            ...JSON.parse(JSON.stringify(context.hostTemplate)) as PowerAutomateHost,
            operationId,
        };
    }
    return {
        apiId: DATAVERSE_API_ID,
        connectionReferenceName: context.connectionReferenceName,
        operationId,
    };
}
function requireString(value: unknown, field: string, node: IRNode): string {
    if (typeof value !== "string" || value.trim().length === 0) {
        throw new Error(`Dataverse node '${node.id}' requires non-empty string config.${field}.`);
    }
    return value;
}
function requireValue(value: unknown, field: string, node: IRNode): unknown {
    if (value === undefined || value === null || value === "") {
        throw new Error(`Dataverse node '${node.id}' requires config.${field}.`);
    }
    return value;
}
function requireRecord(value: unknown, field: string, node: IRNode): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error(`Dataverse node '${node.id}' requires object config.${field}.`);
    }
    return value as Record<string, unknown>;
}
function compileFields(fields: Record<string, unknown>) {
    return Object.fromEntries(Object.entries(fields).map(([name, value]) => [`item/${name}`, value]));
}
export function compileDataverseTrigger(node: IRNode, context: DataverseCompileContext): PowerAutomateAction {
    if (node.brick !== "dataverse.rowChangedTrigger")
        throw new Error(`Unsupported Dataverse trigger '${node.brick}'.`);
    const config = node.config as unknown as DataverseRowChangedTriggerConfig;
    return { type: "OpenApiConnectionWebhook", inputs: { host: createHost("SubscribeWebhookTrigger", context), parameters: {
                "subscriptionRequest/entityname": requireString(config.table, "table", node),
                ...(config.message !== undefined ? { "subscriptionRequest/message": config.message } : {}),
                ...(config.scope !== undefined ? { "subscriptionRequest/scope": config.scope } : {}),
                ...(config.filteringAttributes ? { "subscriptionRequest/filteringattributes": config.filteringAttributes } : {}),
                ...(config.runAs !== undefined ? { "subscriptionRequest/runas": config.runAs } : {}),
            } } };
}
export function compileDataverseAction(node: IRNode, context: DataverseCompileContext): PowerAutomateAction {
    switch (node.brick) {
        case "dataverse.getRow": {
            const c = node.config as unknown as DataverseGetRowConfig;
            return { type: "OpenApiConnection", inputs: { host: createHost("GetItem", context), parameters: { entityName: requireString(c.table, "table", node), recordId: requireValue(c.rowId, "rowId", node) } } };
        }
        case "dataverse.listRows": {
            const c = node.config as unknown as DataverseListRowsConfig;
            return { type: "OpenApiConnection", inputs: { host: createHost("ListRecords", context), parameters: { entityName: requireString(c.table, "table", node), ...(c.filter !== undefined ? { "$filter": c.filter } : {}), ...(c.select !== undefined ? { "$select": c.select } : {}), ...(c.expand !== undefined ? { "$expand": c.expand } : {}), ...(c.top !== undefined ? { "$top": c.top } : {}), ...(c.orderBy !== undefined ? { "$orderby": c.orderBy } : {}) } } };
        }
        case "dataverse.createRow": {
            const c = node.config as unknown as DataverseCreateRowConfig;
            return { type: "OpenApiConnection", inputs: { host: createHost("CreateRecord", context), parameters: { entityName: requireString(c.table, "table", node), ...compileFields(requireRecord(c.fields, "fields", node)) } } };
        }
        case "dataverse.updateRow": {
            const c = node.config as unknown as DataverseUpdateRowConfig;
            return { type: "OpenApiConnection", inputs: { host: createHost("UpdateOnlyRecord", context), parameters: { entityName: requireString(c.table, "table", node), recordId: requireValue(c.rowId, "rowId", node), ...compileFields(requireRecord(c.fields, "fields", node)) } } };
        }
        case "dataverse.deleteRow": throw new Error("dataverse.deleteRow compilation is disabled in V2.2 because it is CRITICAL.");
        default: throw new Error(`Unsupported Dataverse action '${node.brick}'.`);
    }
}