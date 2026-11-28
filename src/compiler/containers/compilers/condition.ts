import type { ContainerCompiler } from "../model.js";
import { validateBranches } from "../validation.js";
export const conditionCompiler: ContainerCompiler = {
    brick: "control.condition",
    validate(context, node) {
        const issues = validateBranches(context, node, ["true", "false"], "CONDITION_BRANCH_MISSING", "CONDITION_BRANCH_INVALID");
        if (!("expression" in node.config)) {
            issues.push({ level: "error", code: "CONDITION_EXPRESSION_MISSING", nodeId: node.id, message: `Condition '${node.id}' requires config.expression.` });
        }
        return issues;
    },
    compile(context, node) {
        return {
            type: "If",
            expression: context.rewriteConfig(node.config.expression),
            actions: context.compileChildren(node.id, "true"),
            else: { actions: context.compileChildren(node.id, "false") },
        };
    },
};