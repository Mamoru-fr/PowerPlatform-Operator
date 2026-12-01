import { createBaseRecognition } from "../context.js";
import type { ConnectorRecognizer } from "../model.js";

/**
 * AI Builder — le dernier connecteur réel d'Odyssée (flow OCRDocument :
 * aibuilderpredict_customprompt). Le prompt custom = recordId dans les
 * parameters ; les entrées du prompt sont dynamiques (item/...).
 */
export const aiBuilderRecognizer: ConnectorRecognizer = {
    family: "aibuilder",
    recognize(context) {
        const isCustomPrompt = context.operationId.includes("customprompt");
        return {
            ...createBaseRecognition(context),
            brick: isCustomPrompt ? "aibuilder.runCustomPrompt" : `aibuilder.${context.operationId || "operation"}`,
            support: isCustomPrompt ? "native" : "recognized",
            risk: "MEDIUM",
            effects: [{
                    kind: "CALLS",
                    resourceType: "aibuilder.prompt",
                    details: { operationId: context.operationId },
                }],
        };
    },
};
