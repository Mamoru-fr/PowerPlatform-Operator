import { createBaseRecognition } from "../context.js";
import type { ConnectorRecognizer } from "../model.js";
export const teamsRecognizer: ConnectorRecognizer = {
    family: "teams",
    recognize(context) {
        return {
            ...createBaseRecognition(context),
            brick: `teams.${context.operationId || "operation"}`,
            support: context.operationId === "PostCardToConversation" ? "native" : "recognized",
            risk: "MEDIUM",
            effects: [{
                    kind: "WRITES",
                    resourceType: "teams",
                    details: { operationId: context.operationId },
                }],
        };
    },
};