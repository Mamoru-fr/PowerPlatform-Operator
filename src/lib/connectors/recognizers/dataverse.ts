import type { ResourceEffect, Risk } from "../../ir/model.js";
import { createBaseRecognition, getTableName, } from "../context.js";
import type { ConnectorRecognition, ConnectorRecognitionContext, ConnectorRecognizer, } from "../model.js";
interface DataverseOperationRule {
    matches(operationId: string): boolean;
    brick: string;
    risk: Risk | ((context: ConnectorRecognitionContext) => Risk);
    effect: ResourceEffect["kind"];
}
const operationRules: DataverseOperationRule[] = [
    {
        matches: (operationId) => operationId.includes("delete"),
        brick: "dataverse.deleteRow",
        risk: "CRITICAL",
        effect: "DELETES",
    },
    {
        matches: (operationId) => operationId.includes("update"),
        brick: "dataverse.updateRow",
        risk: "HIGH",
        effect: "WRITES",
    },
    {
        matches: (operationId) => operationId.includes("create") || operationId.includes("add"),
        brick: "dataverse.createRow",
        risk: "MEDIUM",
        effect: "WRITES",
    },
    {
        matches: (operationId) => operationId.includes("list"),
        brick: "dataverse.listRows",
        risk: (context) => Object.keys(context.parameters).some((key) => key.toLowerCase().includes("filter"))
            ? "LOW"
            : "MEDIUM",
        effect: "READS",
    },
    {
        matches: (operationId) => operationId.includes("get"),
        brick: "dataverse.getRow",
        risk: "LOW",
        effect: "READS",
    },
];
function createTableEffect(kind: ResourceEffect["kind"], context: ConnectorRecognitionContext): ResourceEffect {
    return {
        kind,
        resourceType: "dataverse.table",
        resourceName: getTableName(context.parameters),
    };
}
function recognizeWebhook(context: ConnectorRecognitionContext): ConnectorRecognition {
    const base = createBaseRecognition(context);
    // Le type OpenApiConnectionWebhook est partagé : l'operationId décide
    // de la brique (rowChanged vs business event).
    const brick = context.operationId === "BusinessEventsTrigger"
        ? "dataverse.businessEventTrigger"
        : "dataverse.rowChangedTrigger";
    return {
        ...base,
        brick,
        support: "native",
        risk: "HIGH",
        effects: [{
                ...createTableEffect("TRIGGERS_ON", context),
                details: {
                    operationId: context.operationId,
                    ...(brick === "dataverse.businessEventTrigger" ? { sdkMessage: context.parameters["subscriptionRequest/sdkmessagename"] } : { filteringAttributes: context.parameters["subscriptionRequest/filteringattributes"] }),
                },
            }],
    };
}
export const dataverseRecognizer: ConnectorRecognizer = {
    family: "dataverse",
    recognize(context) {
        if (context.action.type === "OpenApiConnectionWebhook") {
            return recognizeWebhook(context);
        }
        const normalizedOperation = context.operationId.toLowerCase();
        const rule = operationRules.find((currentRule) => currentRule.matches(normalizedOperation));
        if (!rule) {
            const base = createBaseRecognition(context);
            return {
                ...base,
                brick: "dataverse.operation",
                support: "recognized",
                risk: "HIGH",
                effects: [{
                        kind: "USES",
                        resourceType: "dataverse.connector",
                        resourceName: context.referenceName,
                    }],
            };
        }
        const risk = typeof rule.risk === "function"
            ? rule.risk(context)
            : rule.risk;
        return {
            ...createBaseRecognition(context),
            brick: rule.brick,
            support: "native",
            risk,
            effects: [createTableEffect(rule.effect, context)],
        };
    },
};