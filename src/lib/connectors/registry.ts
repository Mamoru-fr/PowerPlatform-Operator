import type { PowerAutomateAction } from "../power-automate/model.js";
import { createRecognitionContext } from "./context.js";
import type { ConnectorRecognition, ConnectorRecognizer, } from "./model.js";
import { dataverseRecognizer } from "./recognizers/dataverse.js";
import { genericMicrosoftRecognizer } from "./recognizers/generic.js";
import { outlookRecognizer } from "./recognizers/outlook.js";
import { sharePointRecognizer } from "./recognizers/sharepoint.js";
import { teamsRecognizer } from "./recognizers/teams.js";
import { aiBuilderRecognizer } from "./recognizers/aibuilder.js";
const recognizers: ConnectorRecognizer[] = [
    dataverseRecognizer,
    sharePointRecognizer,
    teamsRecognizer,
    outlookRecognizer,
    aiBuilderRecognizer,
];
const recognizerByFamily = new Map(recognizers.map((recognizer) => [
    recognizer.family,
    recognizer,
]));
export function recognizeConnector(action: PowerAutomateAction, connectionReferences: Record<string, unknown>): ConnectorRecognition | null {
    const context = createRecognitionContext(action, connectionReferences);
    if (!context) {
        return null;
    }
    const recognizer = recognizerByFamily.get(context.family) ??
        genericMicrosoftRecognizer;
    return recognizer.recognize(context);
}