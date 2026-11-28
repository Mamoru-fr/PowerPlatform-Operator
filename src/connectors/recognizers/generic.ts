import { createBaseRecognition } from "../context.js";
import type { ConnectorRecognizer } from "../model.js";
export const genericMicrosoftRecognizer: ConnectorRecognizer = {
    family: "microsoft",
    recognize(context) {
        return {
            ...createBaseRecognition(context),
            brick: "microsoft.openApiConnection",
            support: "recognized",
            risk: "MEDIUM",
            effects: [{
                    kind: "USES",
                    resourceType: "microsoft.connector",
                    resourceName: context.referenceName,
                    details: {
                        operationId: context.operationId,
                        apiId: context.apiId,
                    },
                }],
        };
    },
};