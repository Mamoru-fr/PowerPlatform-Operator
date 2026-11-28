import type { IRNode, OperatorIR } from "../ir/model.js";
import { isCurrentIterationTarget } from "../expressions/iteration-context.js";
import type { CompileIssue } from "./model.js";
function parentOf(ir: OperatorIR, nodeId: string): string | undefined {
    return ir.edges.find((edge) => edge.kind === "contains" && edge.to === nodeId)?.from;
}
function nearestForeach(ir: OperatorIR, nodeId: string): string | undefined {
    const nodes = new Map(ir.nodes.map((node) => [node.id, node]));
    let parent = parentOf(ir, nodeId);
    while (parent) {
        const node = nodes.get(parent);
        if (!node)
            return undefined;
        if (node.brick === "control.foreach")
            return node.id;
        parent = parentOf(ir, parent);
    }
    return undefined;
}
function hasImplicitIteration(node: IRNode): boolean {
    return node.brick === "core.select" || node.brick === "core.filterArray";
}
export function validateLoopContext(ir: OperatorIR): CompileIssue[] {
    const issues: CompileIssue[] = [];
    const loops = new Set(ir.nodes
        .filter((node) => node.brick === "control.foreach")
        .map((node) => node.id));
    for (const node of ir.nodes) {
        for (const reference of node.references ?? []) {
            if (reference.kind !== "LOOP_ITEM")
                continue;
            if (isCurrentIterationTarget(reference.target)) {
                if (!nearestForeach(ir, node.id) && !hasImplicitIteration(node)) {
                    issues.push({
                        level: "error",
                        code: "ITERATION_CONTEXT_MISSING",
                        nodeId: node.id,
                        message: `Node '${node.id}' uses item() without Foreach, Select or Query iteration context.`,
                    });
                }
                continue;
            }
            if (!loops.has(reference.target)) {
                issues.push({
                    level: "error",
                    code: "LOOP_TARGET_NOT_FOUND",
                    nodeId: node.id,
                    message: `Node '${node.id}' references unknown Foreach '${reference.target}'.`,
                });
            }
        }
    }
    return issues;
}