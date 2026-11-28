import type { ExpressionReference, ReferenceKind } from "../ir/model.js";
import { CURRENT_ITERATION_TARGET } from "./iteration-context.js";
interface ReferencePattern {
    kind: ReferenceKind;
    regex: RegExp;
}
const patterns: ReferencePattern[] = [
    { kind: "ACTION_BODY", regex: /body\(['"]([^'"]+)['"]\)/g },
    { kind: "ACTION_OUTPUT", regex: /outputs\(['"]([^'"]+)['"]\)/g },
    { kind: "VARIABLE", regex: /variables\(['"]([^'"]+)['"]\)/g },
    { kind: "PARAMETER", regex: /parameters\(['"]([^'"]+)['"]\)/g },
    { kind: "LOOP_ITEM", regex: /items\(['"]([^'"]+)['"]\)/g },
    { kind: "TRIGGER", regex: /\btriggerOutputs\(\)/g },
];
function collectStrings(value: unknown, output: string[] = []): string[] {
    if (typeof value === "string") {
        output.push(value);
    }
    else if (Array.isArray(value)) {
        for (const item of value)
            collectStrings(item, output);
    }
    else if (value && typeof value === "object") {
        for (const item of Object.values(value as Record<string, unknown>)) {
            collectStrings(item, output);
        }
    }
    return output;
}
export function analyzeReferences(value: unknown): ExpressionReference[] {
    const references: ExpressionReference[] = [];
    for (const expression of collectStrings(value)) {
        for (const pattern of patterns) {
            pattern.regex.lastIndex = 0;
            let match: RegExpExecArray | null;
            while ((match = pattern.regex.exec(expression)) !== null) {
                references.push({
                    kind: pattern.kind,
                    target: pattern.kind === "TRIGGER" ? "trigger" : match[1],
                    expression,
                });
            }
        }
        if (/\bitem\(\)/.test(expression)) {
            references.push({
                kind: "LOOP_ITEM",
                target: CURRENT_ITERATION_TARGET,
                expression,
            });
        }
    }
    const seen = new Set<string>();
    return references.filter((reference) => {
        const key = `${reference.kind}|${reference.target}|${reference.expression}`;
        if (seen.has(key))
            return false;
        seen.add(key);
        return true;
    });
}