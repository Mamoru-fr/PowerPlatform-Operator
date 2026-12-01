import type { IRNode, OperatorIR } from "../../ir/model.js";
import type { FlowRunStatus, PowerAutomateAction } from "../../power-automate/model.js";
import type { CompilerOptions } from "../options.js";

/** Shared compile-time context passed to every container compiler (type-only, no runtime edge). */
export interface ContainerCompilerContext {
    readonly ir: OperatorIR;
    readonly options: CompilerOptions;
    readonly names: Map<string, string>;
    getChildren(parentId: string, branch: string): IRNode[];
    compileNode(node: IRNode): PowerAutomateAction;
    compileChildren(parentId: string, branch: string): Record<string, PowerAutomateAction>;
    internalRunAfter(nodeId: string, siblings: Set<string>): Record<string, FlowRunStatus[]>;
    rewriteConfig<T>(value: T): T;
    metadata(nodeId: string): {
        operationMetadataId: string;
    };
}

