import { createBaseRecognition } from "../context.js";
import type { ConnectorRecognizer } from "../model.js";
const NATIVE = new Set(["Manager_V2", "SearchUserV2"]);
export const outlookRecognizer: ConnectorRecognizer = {
    family: "outlook",
    recognize(context) {
        const native = NATIVE.has(context.operationId);
        return {
            ...createBaseRecognition(context),
            brick: `outlook.${context.operationId || "operation"}`,
            support: native ? "native" : "recognized",
            risk: native ? "LOW" : "MEDIUM",
            effects: [{ kind: native ? "READS" : "WRITES", resourceType: "outlook", details: { operationId: context.operationId } }],
        };
    },
};