import type { PowerAutomateAction } from "../../../power-automate/model.js";
import type { ContainerCompiler } from "../model.js";

const CASE_PREFIX = "case:";
const DEFAULT_BRANCH = "default";

function switchBranches(
    edges: { kind: string; from: string; branch?: string }[],
    nodeId: string,
): string[] {
    return edges
        .filter((edge) => edge.kind === "contains" && edge.from === nodeId)
        .map((edge) => edge.branch ?? "");
}

function caseValue(branch: string): string {
    return branch.slice(CASE_PREFIX.length);
}

export const switchCompiler: ContainerCompiler = {
    brick: "control.switch",
    validate(context, node) {
        const issues = [];
        const branches = switchBranches(context.ir.edges, node.id);
        const caseValues = new Set<string>();

        if (!("expression" in node.config)) {
            issues.push({
                level: "error" as const,
                code: "SWITCH_EXPRESSION_MISSING",
                nodeId: node.id,
                message: `Switch '${node.id}' requires config.expression.`,
            });
        }

        for (const branch of branches) {
            if (!branch) {
                issues.push({
                    level: "error" as const,
                    code: "SWITCH_BRANCH_MISSING",
                    nodeId: node.id,
                    message: `Switch child of '${node.id}' requires a branch.`,
                });
                continue;
            }

            if (branch === DEFAULT_BRANCH) {
                continue;
            }

            if (!branch.startsWith(CASE_PREFIX) || !caseValue(branch)) {
                issues.push({
                    level: "error" as const,
                    code: "SWITCH_BRANCH_INVALID",
                    nodeId: node.id,
                    message: `Switch branch '${branch}' is invalid. Expected 'case:<value>' or 'default'.`,
                });
                continue;
            }

            const value = caseValue(branch);
            if (caseValues.has(value)) {
                issues.push({
                    level: "error" as const,
                    code: "SWITCH_CASE_DUPLICATE",
                    nodeId: node.id,
                    message: `Switch '${node.id}' contains duplicate case '${value}'.`,
                });
            }
            caseValues.add(value);
        }

        return issues;
    },
    compile(context, node) {
        const branches = switchBranches(context.ir.edges, node.id);
        const caseBranches = [...new Set(
            branches.filter((branch) => branch.startsWith(CASE_PREFIX)),
        )];
        const cases: NonNullable<PowerAutomateAction["cases"]> = {};

        for (const branch of caseBranches) {
            const value = caseValue(branch);
            cases[value] = {
                case: value,
                actions: context.compileChildren(node.id, branch),
            };
        }

        const action: PowerAutomateAction = {
            type: "Switch",
            expression: context.rewriteConfig(node.config.expression),
            cases,
            default: {
                actions: context.compileChildren(node.id, DEFAULT_BRANCH),
            },
        };

        return action;
    },
};