import type { PowerAutomateAction, PowerAutomateHost, } from "./model.js";
export interface OpenApiConnectionInputs {
    host: PowerAutomateHost;
    parameters: Record<string, unknown>;
    authentication?: unknown;
}
export function isRecord(value: unknown): value is Record<string, unknown> {
    return (typeof value === "object" &&
        value !== null &&
        !Array.isArray(value));
}
export function isPowerAutomateAction(value: unknown): value is PowerAutomateAction {
    return (isRecord(value) &&
        typeof value.type === "string");
}
export function isOpenApiConnectionAction(action: PowerAutomateAction): boolean {
    return (action.type === "OpenApiConnection" ||
        action.type === "OpenApiConnectionWebhook");
}
export function isOpenApiConnectionInputs(value: unknown): value is OpenApiConnectionInputs {
    if (!isRecord(value)) {
        return false;
    }
    if (!isRecord(value.host)) {
        return false;
    }
    if (value.parameters !== undefined &&
        !isRecord(value.parameters)) {
        return false;
    }
    return true;
}
export function getOpenApiConnectionInputs(action: PowerAutomateAction): OpenApiConnectionInputs | null {
    if (!isOpenApiConnectionAction(action)) {
        return null;
    }
    if (!isOpenApiConnectionInputs(action.inputs)) {
        return null;
    }
    return {
        ...action.inputs,
        parameters: action.inputs.parameters ?? {},
    };
}
export function isWorkflowAction(action: PowerAutomateAction): boolean {
    return action.type === "Workflow";
}
export function isContainerAction(action: PowerAutomateAction): boolean {
    return [
        "If",
        "Switch",
        "Foreach",
        "Until",
        "Scope",
    ].includes(action.type);
}