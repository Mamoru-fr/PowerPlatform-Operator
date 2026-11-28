import type { ContainerCompiler } from "../model.js";
import { validateBranches } from "../validation.js";
export const scopeCompiler: ContainerCompiler = {
    brick: "control.scope",
    validate(context, node) {
        return validateBranches(context, node, ["body"], "SCOPE_BRANCH_MISSING", "SCOPE_BRANCH_INVALID");
    },
    compile(context, node) {
        return { type: "Scope", actions: context.compileChildren(node.id, "body") };
    },
};