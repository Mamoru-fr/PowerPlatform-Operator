import type { ConnectorMetadata, ResourceEffect, Risk, SupportLevel, } from "../ir/model.js";
import type { PowerAutomateAction, PowerAutomateHost, } from "../power-automate/model.js";
export type ConnectorFamily = "dataverse" | "sharepoint" | "teams" | "outlook" | "aibuilder" | "microsoft";
export interface ConnectorReference {
    api?: {
        id?: string;
    };
    apiId?: string;
}
export interface ConnectorRecognitionContext {
    action: PowerAutomateAction;
    host: PowerAutomateHost;
    parameters: Record<string, unknown>;
    connectionReferences: Record<string, unknown>;
    referenceName: string;
    apiId: string;
    operationId: string;
    family: ConnectorFamily;
}
export interface ConnectorRecognition {
    brick: string;
    support: Extract<SupportLevel, "native" | "recognized">;
    risk: Risk;
    connector: ConnectorMetadata;
    config: Record<string, unknown>;
    effects: ResourceEffect[];
}
export interface ConnectorRecognizer {
    readonly family: ConnectorFamily;
    recognize(context: ConnectorRecognitionContext): ConnectorRecognition | null;
}