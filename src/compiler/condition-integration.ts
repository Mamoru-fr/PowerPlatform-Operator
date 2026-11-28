/**
 * @deprecated Compatibility facade for pre-registry callers.
 * New code must use compiler/containers/registry.ts.
 */
import type { IRNode, OperatorIR } from "../ir/model.js";
import type { PowerAutomateAction } from "../power-automate/model.js";
import type { CompileIssue } from "./model.js";
import type { CompilerOptions } from "./options.js";
import { createContainerCompilerContext } from "./containers/context.js";
import { getContainerCompiler } from "./containers/registry.js";
function requireConditionCompiler() {
    const compiler = getContainerCompiler("control.condition");
    if (!compiler)
        throw new Error("Condition container compiler is not registered.");
    return compiler;
}
export function validateConditionContainers(ir: OperatorIR): CompileIssue[] {
    const context = createContainerCompilerContext(ir, {});
    const compiler = requireConditionCompiler();
    return ir.nodes
        .filter((node) => node.brick === compiler.brick)
        .flatMap((node) => compiler.validate(context, node));
}
export function compileConditionAction(ir: OperatorIR, node: IRNode, options: CompilerOptions): PowerAutomateAction {
    return requireConditionCompiler().compile(createContainerCompilerContext(ir, options), node);
}