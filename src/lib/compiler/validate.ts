import type { OperatorIR } from "../ir/model.js";
import type { CompileIssue, CompileValidation } from "./model.js";
import { validateLoopContext } from "./loop-context.js";
import { validateActionNames } from "./names.js";
import { createContainerCompilerContext } from "./containers/context.js";
import { getContainerCompiler } from "./containers/registry.js";
import { loadCompilerOptions } from "./options.js";
import { NATIVE_OPENAPI_BRICKS, validateNativeOpenApiNode } from "../bricks/microsoft/compiler.js";
import { isGuid, isIntegerInRange, isNonEmptyString, isOneOf } from "../core/fields.js";
export const V23_BRICKS = new Set(["core.manualTrigger", "core.recurrenceTrigger", "core.compose", "core.parseJson", "core.initializeVariable", "core.setVariable", "core.incrementVariable", "core.appendString", "core.appendArray", "core.select", "core.filterArray", "core.response", "powerautomate.childFlow", "control.condition", "control.scope", "control.foreach", "control.switch", "control.until", "control.terminate", "dataverse.rowChangedTrigger", "dataverse.businessEventTrigger", "dataverse.getRow", "dataverse.listRows", "dataverse.createRow", "dataverse.updateRow", "aibuilder.runCustomPrompt", ...NATIVE_OPENAPI_BRICKS.keys()]);
// Single source of truth for supported triggers — validate.ts AND build.ts
// consume it (a hardcoded copy in build.ts caused a build/validate drift).
export const TRIGGER_BRICKS = new Set(["core.manualTrigger", "core.recurrenceTrigger", "dataverse.rowChangedTrigger", "dataverse.businessEventTrigger", "sharepoint.GetOnNewFileItems"]);
const CONTAINER_BRICKS = new Set(["control.condition", "control.scope", "control.foreach", "control.switch", "control.until"]);
/**
 * Containment integrity — hardening decision (Alexis): the validator must be
 * as strict as possible. A malformed containment graph silently ignored at
 * build time is a defect factory (divergent round-trips, compiler loops).
 */
function validateContainmentIntegrity(ir: OperatorIR): CompileIssue[] {
    const issues: CompileIssue[] = [];
    const nodes = new Map(ir.nodes.map((node) => [node.id, node]));
    const containmentEdges = ir.edges.filter((edge) => edge.kind === "contains");
    const parentsByChild = new Map<string, string[]>();
    const childrenByParent = new Map<string, string[]>();
    for (const edge of containmentEdges) {
        const parent = nodes.get(edge.from);
        const child = nodes.get(edge.to);
        if (!parent || !child) {
            continue;
        }
        if (!CONTAINER_BRICKS.has(parent.brick)) {
            issues.push({
                level: "error",
                code: "CONTAINMENT_PARENT_INVALID",
                nodeId: edge.from,
                message: `Containment edge '${edge.from} -> ${edge.to}' starts from non-container brick '${parent.brick}'.`,
            });
        }
        if (TRIGGER_BRICKS.has(child.brick)) {
            issues.push({
                level: "error",
                code: "CONTAINMENT_CHILD_INVALID",
                nodeId: edge.to,
                message: `Trigger '${edge.to}' cannot be nested inside '${edge.from}'.`,
            });
        }
        parentsByChild.set(edge.to, [...(parentsByChild.get(edge.to) ?? []), edge.from]);
        childrenByParent.set(edge.from, [...(childrenByParent.get(edge.from) ?? []), edge.to]);
    }
    for (const [childId, parents] of parentsByChild) {
        if (parents.length > 1) {
            issues.push({
                level: "error",
                code: "MULTIPLE_CONTAINER_PARENTS",
                nodeId: childId,
                message: `Node '${childId}' belongs to ${parents.length} containers: ${parents.join(", ")}.`,
            });
        }
    }
    // Cycle detection (DFS with coloring) — a containment cycle would loop
    // the compiler forever; it must die at validation.
    const VISITING = 1;
    const DONE = 2;
    const state = new Map<string, number>();
    const visit = (nodeId: string, path: string[]): boolean => {
        state.set(nodeId, VISITING);
        for (const childId of childrenByParent.get(nodeId) ?? []) {
            const childState = state.get(childId);
            if (childState === VISITING) {
                issues.push({
                    level: "error",
                    code: "CONTAINMENT_CYCLE",
                    nodeId: childId,
                    message: `Containment cycle detected: ${[...path, nodeId, childId].join(" -> ")}.`,
                });
                return true;
            }
            if (childState === DONE) {
                continue;
            }
            if (visit(childId, [...path, nodeId])) {
                return true;
            }
        }
        state.set(nodeId, DONE);
        return false;
    };
    for (const parentId of childrenByParent.keys()) {
        if (!state.has(parentId)) {
            if (visit(parentId, [])) {
                break;
            }
        }
    }
    return issues;
}
export function validateCompilableIR(ir: OperatorIR): CompileValidation {
    const issues: CompileIssue[] = [];
    const triggers = ir.nodes.filter(n => TRIGGER_BRICKS.has(n.brick));
    if (triggers.length !== 1)
        issues.push({ level: "error", code: "TRIGGER_COUNT", message: `V2.3 requires exactly one supported trigger; found ${triggers.length}.` });
    const context = createContainerCompilerContext(ir, loadCompilerOptions());
    for (const n of ir.nodes) {
        if (n.brick === "dataverse.deleteRow") {
            issues.push({ level: "error", code: "CRITICAL_BRICK_DISABLED", nodeId: n.id, message: "dataverse.deleteRow compilation is disabled in V2.3." });
            continue;
        }
        if (n.brick === "core.expressionLegacy") {
            issues.push({ level: "error", code: "LEGACY_EXPRESSION_NOT_COMPILABLE", nodeId: n.id, message: `Brick '${n.id}' uses the legacy Expression type (decision D8): not compilable. Remove or replace the action.` });
            continue;
        }
        if (!V23_BRICKS.has(n.brick)) {
            issues.push({ level: "error", code: "UNSUPPORTED_BRICK", nodeId: n.id, message: `Brick '${n.brick}' is not compilable in V2.3.` });
            continue;
        }
        if (n.brick === "core.response") {
            const statusCode = n.config.statusCode;
            if (statusCode === undefined || statusCode === null || statusCode === "") {
                issues.push({ level: "error", code: "RESPONSE_STATUS_CODE_MISSING", nodeId: n.id, message: `Response brick '${n.id}' is missing 'statusCode' in config.` });
            }
            else if (!isIntegerInRange(statusCode, 100, 599)) {
                issues.push({ level: "error", code: "RESPONSE_STATUS_CODE_INVALID", nodeId: n.id, message: `Response brick '${n.id}' has invalid statusCode '${String(statusCode)}': expected an integer between 100 and 599.` });
            }
        }
        if (n.brick === "powerautomate.childFlow") {
            const workflowId = n.config.workflowId;
            if (!isNonEmptyString(workflowId)) {
                issues.push({ level: "error", code: "CHILDFLOW_WORKFLOW_ID_MISSING", nodeId: n.id, message: `Child flow brick '${n.id}' is missing 'workflowId' in config.` });
            }
            else if (!isGuid(workflowId)) {
                issues.push({ level: "error", code: "CHILDFLOW_WORKFLOW_ID_INVALID", nodeId: n.id, message: `Child flow brick '${n.id}' has invalid workflowId '${workflowId}': expected the child flow GUID.` });
            }
        }
        if (n.brick === "core.recurrenceTrigger") {
            const recurrence = n.config.recurrence;
            if (!recurrence || typeof recurrence !== "object" || Array.isArray(recurrence)) {
                issues.push({ level: "error", code: "RECURRENCE_SCHEDULE_MISSING", nodeId: n.id, message: `Recurrence trigger '${n.id}' is missing 'recurrence' in config.` });
            }
            else {
                const schedule = recurrence as Record<string, unknown>;
                if (!isOneOf(schedule.frequency, ["Second", "Minute", "Hour", "Day", "Week", "Month"])) {
                    issues.push({ level: "error", code: "RECURRENCE_FREQUENCY_INVALID", nodeId: n.id, message: `Recurrence trigger '${n.id}' has invalid frequency '${String(schedule.frequency)}': expected Second, Minute, Hour, Day, Week or Month.` });
                }
                if (!isIntegerInRange(schedule.interval, 1, 512)) {
                    issues.push({ level: "error", code: "RECURRENCE_INTERVAL_INVALID", nodeId: n.id, message: `Recurrence trigger '${n.id}' has invalid interval '${String(schedule.interval)}': expected an integer between 1 and 512.` });
                }
            }
        }
        if (n.brick === "dataverse.businessEventTrigger") {
            const config = n.config as Record<string, unknown>;
            if (!isNonEmptyString(config.table)) {
                issues.push({ level: "error", code: "BUSINESS_EVENT_TABLE_MISSING", nodeId: n.id, message: `Business event trigger '${n.id}' is missing a non-empty 'table' in config.` });
            }
            if (!isNonEmptyString(config.sdkMessage)) {
                issues.push({ level: "error", code: "BUSINESS_EVENT_SDK_MESSAGE_MISSING", nodeId: n.id, message: `Business event trigger '${n.id}' is missing a non-empty 'sdkMessage' in config.` });
            }
        }
        if (n.brick === "aibuilder.runCustomPrompt") {
            const config = n.config as Record<string, unknown>;
            if (!isNonEmptyString(config.promptId)) {
                issues.push({ level: "error", code: "AIBUILDER_PROMPT_ID_MISSING", nodeId: n.id, message: `AI Builder prompt '${n.id}' is missing a non-empty 'promptId' in config.` });
            }
            if (!config.parameters || typeof config.parameters !== "object" || Array.isArray(config.parameters)) {
                issues.push({ level: "error", code: "AIBUILDER_PARAMETERS_MISSING", nodeId: n.id, message: `AI Builder prompt '${n.id}' requires a 'parameters' object in config.` });
            }
        }
        if (NATIVE_OPENAPI_BRICKS.has(n.brick)) {
            for (const code of validateNativeOpenApiNode(n)) {
                issues.push({ level: "error", code, nodeId: n.id, message: `OpenAPI brick '${n.brick}' is missing a required donor-contract parameter.` });
            }
        }
        const compiler = getContainerCompiler(n.brick);
        if (compiler)
            issues.push(...compiler.validate(context, n));
    }
    issues.push(...validateLoopContext(ir), ...validateActionNames(ir), ...validateContainmentIntegrity(ir));
    const ids = new Set(ir.nodes.map(n => n.id));
    for (const e of ir.edges)
        if (!ids.has(e.from) || !ids.has(e.to))
            issues.push({ level: "error", code: "DANGLING_EDGE", message: `Edge ${e.from} -> ${e.to} references a missing node.` });
    const supportedNodes = ir.nodes.filter(n => V23_BRICKS.has(n.brick)).length;
    return { valid: !issues.some(i => i.level === "error"), issues, supportedNodes, unsupportedNodes: ir.nodes.length - supportedNodes };
}