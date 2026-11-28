import type { OperatorIR } from "../ir/model.js";
import type { CompileIssue, CompileValidation } from "./model.js";
import { validateLoopContext } from "./loop-context.js";
import { validateActionNames } from "./names.js";
import { createContainerCompilerContext } from "./containers/context.js";
import { getContainerCompiler } from "./containers/registry.js";
import { loadCompilerOptions } from "./options.js";
import { NATIVE_OPENAPI_BRICKS, validateNativeOpenApiNode } from "../bricks/microsoft/compiler.js";
export const V23_BRICKS = new Set(["core.manualTrigger", "core.compose", "core.parseJson", "core.initializeVariable", "core.setVariable", "core.incrementVariable", "core.appendString", "core.appendArray", "core.select", "core.filterArray", "control.condition", "control.scope", "control.foreach", "control.switch", "control.until", "control.terminate", "dataverse.rowChangedTrigger", "dataverse.getRow", "dataverse.listRows", "dataverse.createRow", "dataverse.updateRow", ...NATIVE_OPENAPI_BRICKS.keys()]);
const TRIGGER_BRICKS = new Set(["core.manualTrigger", "dataverse.rowChangedTrigger", "sharepoint.GetOnNewFileItems"]);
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
        if (!V23_BRICKS.has(n.brick)) {
            issues.push({ level: "error", code: "UNSUPPORTED_BRICK", nodeId: n.id, message: `Brick '${n.brick}' is not compilable in V2.3.` });
            continue;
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
    issues.push(...validateLoopContext(ir), ...validateActionNames(ir));
    const ids = new Set(ir.nodes.map(n => n.id));
    for (const e of ir.edges)
        if (!ids.has(e.from) || !ids.has(e.to))
            issues.push({ level: "error", code: "DANGLING_EDGE", message: `Edge ${e.from} -> ${e.to} references a missing node.` });
    const supportedNodes = ir.nodes.filter(n => V23_BRICKS.has(n.brick)).length;
    return { valid: !issues.some(i => i.level === "error"), issues, supportedNodes, unsupportedNodes: ir.nodes.length - supportedNodes };
}