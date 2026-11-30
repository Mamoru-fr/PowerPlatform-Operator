import type { IRNode } from "../../ir/model.js";
import type { CompileIssue } from "../model.js";
import type { ContainerCompilerContext } from "./context-types.js";
export function validateBranches(context: ContainerCompilerContext, node: IRNode, allowed: readonly string[], missingCode: string, invalidCode: string): CompileIssue[] {
    const issues: CompileIssue[] = [];
    for (const edge of context.ir.edges.filter((item) => item.kind === "contains" && item.from === node.id)) {
        if (edge.branch === undefined) {
            issues.push({ level: "error", code: missingCode, nodeId: edge.to, message: `Container child '${edge.to}' has no branch.` });
        }
        else if (!allowed.includes(edge.branch)) {
            issues.push({ level: "error", code: invalidCode, nodeId: edge.to, message: `Container child '${edge.to}' uses invalid branch '${edge.branch}'. Expected: ${allowed.join(", ")}.` });
        }
    }
    return issues;
}