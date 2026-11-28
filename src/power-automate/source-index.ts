import { parseFlow } from "../flows/model.js";
import { isPowerAutomateAction, } from "./guards.js";
import type { PowerAutomateAction, } from "./model.js";
export interface SourceNode {
    path: string;
    name: string;
    kind: "trigger" | "action";
    value: PowerAutomateAction;
}
interface ChildActionGroup {
    segment: string;
    actions: Record<string, PowerAutomateAction>;
}
function getChildActionGroups(action: PowerAutomateAction): ChildActionGroup[] {
    const groups: ChildActionGroup[] = [];
    if (action.actions) {
        groups.push({
            segment: "actions",
            actions: action.actions,
        });
    }
    if (action.else?.actions) {
        groups.push({
            segment: "else/actions",
            actions: action.else.actions,
        });
    }
    for (const [caseName, currentCase] of Object.entries(action.cases ?? {})) {
        if (!currentCase.actions) {
            continue;
        }
        groups.push({
            segment: `cases/${caseName}/actions`,
            actions: currentCase.actions,
        });
    }
    if (action.default?.actions) {
        groups.push({
            segment: "default/actions",
            actions: action.default.actions,
        });
    }
    return groups;
}
function requirePowerAutomateAction(value: unknown, path: string): PowerAutomateAction {
    if (!isPowerAutomateAction(value)) {
        throw new Error(`Invalid Power Automate action at '${path}'.`);
    }
    return value;
}
function indexActions(actions: Record<string, unknown>, prefix: string, index: Map<string, SourceNode>): void {
    for (const [name, rawAction] of Object.entries(actions)) {
        const path = `${prefix}/${name}`;
        const action = requirePowerAutomateAction(rawAction, path);
        index.set(path, {
            path,
            name,
            kind: "action",
            value: action,
        });
        for (const childGroup of getChildActionGroups(action)) {
            indexActions(childGroup.actions, `${path}/${childGroup.segment}`, index);
        }
    }
}
export function indexFlowSource(clientdata: string) {
    const root = parseFlow(clientdata);
    const index = new Map<string, SourceNode>();
    for (const [name, rawTrigger] of Object.entries(root.properties.definition.triggers)) {
        const path = `triggers/${name}`;
        const trigger = requirePowerAutomateAction(rawTrigger, path);
        index.set(path, {
            path,
            name,
            kind: "trigger",
            value: trigger,
        });
    }
    indexActions(root.properties.definition.actions, "actions", index);
    return {
        root,
        map: index,
    };
}