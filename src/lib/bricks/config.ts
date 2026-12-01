import type { PowerAutomateAction } from "../power-automate/model.js";
function getDataverseTable(parameters: Record<string, unknown>): unknown {
    return parameters.entityName ??
        parameters.tableName ??
        parameters.table ??
        parameters["subscriptionRequest/entityname"];
}
function extractDataverseFields(parameters: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(parameters)
        .filter(([key]) => key.startsWith("item/"))
        .map(([key, value]) => [
        key.slice("item/".length),
        value,
    ]));
}
export function importConnectorConfig(operationId: string, parameters: Record<string, unknown>): Record<string, unknown> {
    switch (operationId) {
        case "SubscribeWebhookTrigger":
            return {
                table: getDataverseTable(parameters),
                message: parameters["subscriptionRequest/message"],
                scope: parameters["subscriptionRequest/scope"],
                filteringAttributes: parameters["subscriptionRequest/filteringattributes"],
                runAs: parameters["subscriptionRequest/runas"],
            };
        case "BusinessEventsTrigger":
            return {
                table: getDataverseTable(parameters),
                sdkMessage: parameters["subscriptionRequest/sdkmessagename"],
                catalog: parameters.catalog,
                category: parameters.category,
            };
        case "aibuilderpredict_customprompt": {
            const { recordId, ...rest } = parameters;
            return {
                promptId: recordId,
                parameters: rest,
            };
        }
        case "GetItem":
        case "GetRecord":
            return {
                table: getDataverseTable(parameters),
                rowId: parameters.recordId,
            };
        case "ListRecords":
            return {
                table: getDataverseTable(parameters),
                filter: parameters["$filter"],
                select: parameters["$select"],
                expand: parameters["$expand"],
                top: parameters["$top"],
                orderBy: parameters["$orderby"],
            };
        case "CreateRecord":
            return {
                table: getDataverseTable(parameters),
                fields: extractDataverseFields(parameters),
            };
        case "UpdateOnlyRecord":
            return {
                table: getDataverseTable(parameters),
                rowId: parameters.recordId,
                fields: extractDataverseFields(parameters),
            };
        case "DeleteRecord":
            return {
                table: getDataverseTable(parameters),
                rowId: parameters.recordId,
            };
        default:
            return {
                operationId,
                parameters,
            };
    }
}
export function importNativeConfig(type: string, source: PowerAutomateAction | undefined): Record<string, unknown> {
    switch (type) {
        case "Compose":
            return { value: source?.inputs };
        case "ParseJson": {
            const inputs = source?.inputs as Record<string, unknown> | undefined;
            return {
                content: inputs?.content,
                schema: inputs?.schema,
            };
        }
        case "InitializeVariable":
        case "SetVariable":
        case "AppendToArrayVariable":
        case "AppendToStringVariable":
        case "IncrementVariable":
        case "Terminate":
            return { inputs: source?.inputs };
        case "If":
            return { expression: source?.expression };
        case "Switch":
            return {
                expression: source?.expression,
                cases: Object.keys(source?.cases ?? {}),
            };
        case "Foreach":
            return { foreach: source?.foreach };
        case "Until":
            return {
                expression: source?.expression,
                limit: source?.limit,
            };
        case "Workflow": {
            const inputs = source?.inputs as Record<string, unknown> | undefined;
            const host = inputs?.host as Record<string, unknown> | undefined;
            return {
                workflowId: host?.workflowReferenceName,
                inputs: inputs?.body ?? {},
            };
        }
        case "Recurrence":
            return { recurrence: source?.recurrence };
        case "Expression":
            // Decision D8: legacy type, recognized but never compiled.
            return { legacy: true, inputs: source?.inputs };
        case "Response": {
            const inputs = source?.inputs as Record<string, unknown> | undefined;
            return {
                statusCode: inputs?.statusCode,
                body: inputs?.body,
                headers: inputs?.headers,
                schema: inputs?.schema,
            };
        }
        case "Request":
            return {
                kind: source?.kind,
                inputs: source?.inputs,
            };
        default:
            return {
                inputs: source?.inputs,
            };
    }
}