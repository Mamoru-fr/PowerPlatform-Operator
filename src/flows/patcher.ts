import { parseFlow } from "./model.js";
export type SemanticPatch = {
    kind: "updateActionInput";
    actionName: string;
    before: unknown;
    after: unknown;
};
export function planUpdateActionInput(clientdata: string, actionName: string, newValue: string) {
    const root = parseFlow(clientdata);
    const action = root.properties.definition.actions[actionName];
    if (!action)
        throw new Error(`Action '${actionName}' not found.`);
    if (action.type !== "Compose")
        throw new Error(`V1 only supports Compose inputs. '${actionName}' is '${action.type}'.`);
    const patch: SemanticPatch = { kind: "updateActionInput", actionName, before: action.inputs, after: newValue };
    action.inputs = newValue;
    return { patch, clientdata: JSON.stringify(root) };
}
export function assertPatchApplied(clientdata: string, patch: SemanticPatch) {
    const value = parseFlow(clientdata).properties.definition.actions[patch.actionName]?.inputs;
    if (JSON.stringify(value) !== JSON.stringify(patch.after))
        throw new Error("Semantic patch verification failed.");
}