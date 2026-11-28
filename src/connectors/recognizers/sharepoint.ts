import type { ResourceEffect, Risk } from "../../ir/model.js";
import { createBaseRecognition } from "../context.js";
import type { ConnectorRecognitionContext, ConnectorRecognizer, } from "../model.js";
function getSharePointEffect(context: ConnectorRecognitionContext): ResourceEffect {
    const operation = context.operationId.toLowerCase();
    const kind: ResourceEffect["kind"] = operation.includes("delete")
        ? "DELETES"
        : operation.includes("create") || operation.includes("update")
            ? "WRITES"
            : "READS";
    const target = context.parameters.dataset ??
        context.parameters.siteAddress;
    return {
        kind,
        resourceType: "sharepoint.resource",
        resourceName: typeof target === "string" ? target : "",
        details: { operationId: context.operationId },
    };
}
function riskForEffect(effect: ResourceEffect): Risk {
    if (effect.kind === "DELETES") {
        return "CRITICAL";
    }
    if (effect.kind === "WRITES") {
        return "HIGH";
    }
    return "LOW";
}
const NATIVE = new Set(["CreateFile", "CreateNewFolder", "CreateSharingLink", "GetFileContent", "GetFileItems", "GetOnNewFileItems", "PatchFileItem"]);
export const sharePointRecognizer: ConnectorRecognizer = {
    family: "sharepoint",
    recognize(context) {
        const effect = getSharePointEffect(context);
        return {
            ...createBaseRecognition(context),
            brick: `sharepoint.${context.operationId || "operation"}`,
            support: NATIVE.has(context.operationId) ? "native" : "recognized",
            risk: riskForEffect(effect),
            effects: [effect],
        };
    },
};