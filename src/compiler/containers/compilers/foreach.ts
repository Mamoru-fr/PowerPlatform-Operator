import type { ContainerCompiler } from "../model.js";
import { validateBranches } from "../validation.js";
export const foreachCompiler: ContainerCompiler = {
    brick: "control.foreach",
    validate(context, node) {
        const issues = validateBranches(context, node, ["body"], "FOREACH_BRANCH_MISSING", "FOREACH_BRANCH_INVALID");
        if (typeof node.config.foreach !== "string" || !node.config.foreach.trim()) {
            issues.push({ level: "error", code: "FOREACH_EXPRESSION_MISSING", nodeId: node.id, message: `Foreach '${node.id}' requires non-empty config.foreach.` });
        }
        return issues;
    },
    compile(context, node) {
        return {
            type: "Foreach",
            foreach: context.rewriteConfig(node.config.foreach),
            actions: context.compileChildren(node.id, "body"),
        };
    },
};