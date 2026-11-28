import type { CompileIssue } from "../../model.js";
import type { ContainerCompiler } from "../model.js";
import { validateBranches } from "../validation.js";

interface UntilLimit {
    count: number;
    timeout: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateLimit(nodeId: string, value: unknown): CompileIssue[] {
    if (!isRecord(value)) {
        return [{
            level: "error",
            code: "UNTIL_LIMIT_INVALID",
            nodeId,
            message: `Until '${nodeId}' requires object config.limit.`,
        }];
    }
    const issues: CompileIssue[] = [];
    if (!Number.isInteger(value.count) || Number(value.count) <= 0) {
        issues.push({
            level: "error",
            code: "UNTIL_COUNT_INVALID",
            nodeId,
            message: `Until '${nodeId}' requires a positive integer config.limit.count.`,
        });
    }
    if (typeof value.timeout !== "string" || !value.timeout.trim()) {
        issues.push({
            level: "error",
            code: "UNTIL_TIMEOUT_INVALID",
            nodeId,
            message: `Until '${nodeId}' requires non-empty config.limit.timeout.`,
        });
    }
    return issues;
}

export const untilCompiler: ContainerCompiler = {
    brick: "control.until",
    validate(context, node) {
        const issues = validateBranches(
            context,
            node,
            ["body"],
            "UNTIL_BRANCH_MISSING",
            "UNTIL_BRANCH_INVALID",
        );
        if (typeof node.config.expression !== "string" || !node.config.expression.trim()) {
            issues.push({
                level: "error",
                code: "UNTIL_EXPRESSION_MISSING",
                nodeId: node.id,
                message: `Until '${node.id}' requires non-empty config.expression.`,
            });
        }
        issues.push(...validateLimit(node.id, node.config.limit));
        return issues;
    },
    compile(context, node) {
        return {
            type: "Until",
            expression: context.rewriteConfig(node.config.expression),
            limit: context.rewriteConfig(node.config.limit) as UntilLimit,
            actions: context.compileChildren(node.id, "body"),
        };
    },
};