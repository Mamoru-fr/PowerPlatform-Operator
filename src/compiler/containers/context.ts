import type { IREdge, IRNode, OperatorIR } from "../../ir/model.js";
import type { FlowRunStatus, PowerAutomateAction } from "../../power-automate/model.js";
import { compileAction } from "../bricks.js";
import type { CompilerOptions } from "../options.js";
import { buildActionNameMap, rewriteActionReferences } from "../names.js";
import { operationMetadata } from "../metadata.js";
import { getContainerCompiler } from "./registry.js";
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
function statuses(values?: string[]): FlowRunStatus[] {
    return values?.length ? values as FlowRunStatus[] : ["Succeeded"];
}
export function createContainerCompilerContext(ir: OperatorIR, options: CompilerOptions): ContainerCompilerContext {
    const names = buildActionNameMap(ir);
    const nodes = new Map(ir.nodes.map((node) => [node.id, node]));
    const context: ContainerCompilerContext = {
        ir,
        options,
        names,
        getChildren(parentId, branch) {
            return ir.edges
                .filter((edge) => edge.kind === "contains" && edge.from === parentId && edge.branch === branch)
                .map((edge) => nodes.get(edge.to))
                .filter((node): node is IRNode => Boolean(node));
        },
        compileNode(node) {
            const rewritten: IRNode = {
                ...node,
                config: rewriteActionReferences(node.config, names),
            };
            const compiler = getContainerCompiler(node.brick);
            return compiler
                ? compiler.compile(context, rewritten)
                : compileAction(rewritten, options);
        },
        compileChildren(parentId, branch) {
            const children = context.getChildren(parentId, branch);
            const siblingIds = new Set(children.map((child) => child.id));
            return Object.fromEntries(children.map((child) => {
                const name = names.get(child.id);
                if (!name)
                    throw new Error(`Missing normalized name for '${child.id}'.`);
                return [name, {
                        ...context.compileNode(child),
                        metadata: context.metadata(child.id),
                        runAfter: context.internalRunAfter(child.id, siblingIds),
                    }];
            }));
        },
        internalRunAfter(nodeId, siblings) {
            return Object.fromEntries(ir.edges
                .filter((edge: IREdge) => edge.kind === "control" && edge.to === nodeId && siblings.has(edge.from))
                .map((edge) => [
                names.get(edge.from) ?? edge.from,
                statuses(edge.statuses),
            ]));
        },
        rewriteConfig<T>(value: T): T {
            return rewriteActionReferences(value, names);
        },
        metadata(nodeId) {
            return operationMetadata(nodeId);
        },
    };
    return context;
}