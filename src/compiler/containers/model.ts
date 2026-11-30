import type { IRNode } from "../../ir/model.js";
import type { PowerAutomateAction } from "../../power-automate/model.js";
import type { CompileIssue } from "../model.js";
import type { ContainerCompilerContext } from "./context-types.js";
export interface ContainerCompiler {
    readonly brick: string;
    validate(context: ContainerCompilerContext, node: IRNode): CompileIssue[];
    compile(context: ContainerCompilerContext, node: IRNode): PowerAutomateAction;
}