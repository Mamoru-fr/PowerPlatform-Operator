/**
 * @deprecated Compatibility facade for pre-registry callers.
 * New code must register a ContainerCompiler implementation.
 */
import type { IRNode, OperatorIR } from "../ir/model.js";
import type { PowerAutomateAction } from "../power-automate/model.js";
import type { CompileIssue } from "./model.js";
import type { CompilerOptions } from "./options.js";
import { createContainerCompilerContext } from "./containers/context.js";
import { getContainerCompiler } from "./containers/registry.js";
function requireCompiler(brick: string) {
    const compiler = getContainerCompiler(brick);
    if (!compiler)
        throw new Error(`Container compiler '${brick}' is not registered.`);
    return compiler;
}
function validate(ir: OperatorIR, brick: string): CompileIssue[] {
    const context = createContainerCompilerContext(ir, {});
    const compiler = requireCompiler(brick);
    return ir.nodes
        .filter((node) => node.brick === brick)
        .flatMap((node) => compiler.validate(context, node));
}
function compile(ir: OperatorIR, node: IRNode, options: CompilerOptions): PowerAutomateAction {
    return requireCompiler(node.brick).compile(createContainerCompilerContext(ir, options), node);
}
export const validateScopeContainers = (ir: OperatorIR) => validate(ir, "control.scope");
export const validateForeachContainers = (ir: OperatorIR) => validate(ir, "control.foreach");
export const compileScopeAction = compile;
export const compileForeachAction = compile;