import type { PowerAutomateAction } from "../../power-automate/model.js";
import { listEnvironmentVariables, type EnvironmentVariableInfo } from "../../environment-variables/repository.js";
import { resolveResourceCandidate } from "../../resolution/auto.js";

export interface ExternalDependency {
    kind: "ACTION" | "VARIABLE" | "LOOP";
    target: string;
    path: string;
    expression: string;
}
const ACTION_PATTERN = /\b(?:body|outputs)\((['"])([^'"]+)\1\)/g;
const VARIABLE_PATTERN = /\bvariables\((['"])([^'"]+)\1\)/g;
const LOOP_PATTERN = /\bitems\((['"])([^'"]+)\1\)/g;
function visit(value: unknown, path: string, output: ExternalDependency[]): void {
    if (typeof value === "string") {
        for (const [kind, pattern] of [
            ["ACTION", ACTION_PATTERN],
            ["VARIABLE", VARIABLE_PATTERN],
            ["LOOP", LOOP_PATTERN],
        ] as const) {
            pattern.lastIndex = 0;
            let match: RegExpExecArray | null;
            while ((match = pattern.exec(value)) !== null) {
                output.push({ kind, target: match[2], path, expression: value });
            }
        }
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((item, index) => visit(item, `${path}[${index}]`, output));
        return;
    }
    if (value && typeof value === "object") {
        for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
            visit(item, path ? `${path}.${key}` : key, output);
        }
    }
}
export function findExternalDependencies(action: PowerAutomateAction): ExternalDependency[] {
    const output: ExternalDependency[] = [];
    visit(action.inputs, "inputs", output);
    visit(action.expression, "expression", output);
    return output;
}
function replacementFor(parameter: string, current: unknown): unknown {
    if (parameter === "folderPath" || parameter === "parameters/path") {
        return "/";
    }
    if (parameter === "inferContentType" || parameter === "isSearchTermRequired") {
        return false;
    }
    if (parameter === "viewScopeOption") {
        return "Recursive";
    }
    if (parameter === "body" || parameter === "body/messageBody") {
        return typeof current === "string" ? "TEST" : {};
    }
    if (parameter === "poster" || parameter === "location" || parameter === "permission/type" || parameter === "permission/scope") {
        return current;
    }
    if (parameter === "id" || parameter === "name" || parameter === "searchTerm" || parameter === "body/recipient" || parameter.startsWith("item/")) {
        return "TEST_VALUE";
    }
    return current;
}
function sanitizeParameters(parameters: Record<string, unknown>): { parameters: Record<string, unknown>; sanitized: ExternalDependency[] } {
    const result = structuredClone(parameters);
    const sanitized: ExternalDependency[] = [];
    for (const [key, value] of Object.entries(result)) {
        const dependencies: ExternalDependency[] = [];
        visit(value, `inputs.parameters.${key}`, dependencies);
        if (!dependencies.length) {
            continue;
        }
        result[key] = replacementFor(key, value);
        sanitized.push(...dependencies);
    }
    return { parameters: result, sanitized };
}

const PARAMETER_SCHEMA_PATTERN = /parameters\((['"])([^'"]*\(([^()]+)\)[^'"]*)\1\)/g;
export async function resolveEnvironmentParameters(action: PowerAutomateAction): Promise<{ action: PowerAutomateAction; resolvedKeys: string[] }> {
    const updated = structuredClone(action);
    const inputs = updated.inputs && typeof updated.inputs === "object" && !Array.isArray(updated.inputs)
        ? updated.inputs as Record<string, unknown>
        : {};
    const parameters = inputs.parameters && typeof inputs.parameters === "object" && !Array.isArray(inputs.parameters)
        ? structuredClone(inputs.parameters) as Record<string, unknown>
        : {};
    const variables = await listEnvironmentVariables();
    const bySchema = new Map(variables.map((item) => [item.schemaName.toLowerCase(), item.effectiveValue]));
    const resolvedKeys: string[] = [];
    for (const [key, value] of Object.entries(parameters)) {
        if (typeof value !== "string") continue;
        PARAMETER_SCHEMA_PATTERN.lastIndex = 0;
        const matches = [...value.matchAll(PARAMETER_SCHEMA_PATTERN)];
        if (!matches.length) continue;
        let replaced = value;
        let complete = true;
        for (const match of matches) {
            const resolved = bySchema.get(match[3].trim().toLowerCase());
            if (!resolved) {
                complete = false;
                break;
            }
            replaced = replaced.replace(match[0], resolved);
        }
        if (complete) {
            parameters[key] = replaced.startsWith("@") && matches.length === 1 && replaced === `@${bySchema.get(matches[0][3].trim().toLowerCase())}`
                ? bySchema.get(matches[0][3].trim().toLowerCase())! : replaced;
            resolvedKeys.push(key);
        }
    }
    inputs.parameters = parameters;
    updated.inputs = inputs;
    return { action: updated, resolvedKeys: resolvedKeys.sort() };
}


function actionParameters(action: PowerAutomateAction): Record<string, unknown> {
    const inputs = action.inputs && typeof action.inputs === "object" && !Array.isArray(action.inputs)
        ? action.inputs as Record<string, unknown>
        : {};
    return inputs.parameters && typeof inputs.parameters === "object" && !Array.isArray(inputs.parameters)
        ? inputs.parameters as Record<string, unknown>
        : {};
}
function sharePointSiteCandidate(item: EnvironmentVariableInfo): boolean {
    const signature = `${item.schemaName} ${item.displayName}`.toLowerCase();
    return Boolean(item.effectiveValue) &&
        /^https?:\/\//i.test(item.effectiveValue) &&
        signature.includes("sharepoint") &&
        signature.includes("site");
}
function sharePointTableCandidate(item: EnvironmentVariableInfo): boolean {
    const signature = `${item.schemaName} ${item.displayName}`.toLowerCase();
    return Boolean(item.effectiveValue) &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.effectiveValue) &&
        signature.includes("sharepoint") &&
        (signature.includes("folder") || signature.includes("library") || signature.includes("list"));
}
export async function resolveIntegrationResourceParameters(
    action: PowerAutomateAction,
    explicitOverrideKeys: ReadonlySet<string>,
): Promise<{ action: PowerAutomateAction; resolvedKeys: string[]; sources: Record<string, string> }> {
    const updated = structuredClone(action);
    const parameters = actionParameters(updated);
    const unresolved = new Set(unresolvedDynamicParameters(updated));
    const resolvedKeys: string[] = [];
    const sources: Record<string, string> = {};
    const variables = await listEnvironmentVariables();
    if (unresolved.has("dataset") && !explicitOverrideKeys.has("dataset")) {
        const selected = await resolveResourceCandidate({
            resourceName: "sharepoint_site",
            candidates: variables.filter(sharePointSiteCandidate),
            id: (item) => item.schemaName,
            label: (item) => `${item.displayName || item.schemaName} [${item.schemaName}]`,
        });
        parameters.dataset = selected.effectiveValue;
        resolvedKeys.push("dataset");
        sources.dataset = selected.schemaName;
    }
    if (unresolved.has("table") && !explicitOverrideKeys.has("table")) {
        const selected = await resolveResourceCandidate({
            resourceName: "sharepoint_library",
            candidates: variables.filter(sharePointTableCandidate),
            id: (item) => item.schemaName,
            label: (item) => `${item.displayName || item.schemaName} [${item.schemaName}]`,
        });
        parameters.table = selected.effectiveValue;
        resolvedKeys.push("table");
        sources.table = selected.schemaName;
    }
    return { action: updated, resolvedKeys, sources };
}

export function applyIntegrationParameterOverrides(action: PowerAutomateAction, overrides: Record<string, unknown>): { action: PowerAutomateAction; overriddenKeys: string[] } {
    const updated = structuredClone(action);
    const inputs = updated.inputs && typeof updated.inputs === "object" && !Array.isArray(updated.inputs)
        ? updated.inputs as Record<string, unknown>
        : {};
    const parameters = inputs.parameters && typeof inputs.parameters === "object" && !Array.isArray(inputs.parameters)
        ? structuredClone(inputs.parameters) as Record<string, unknown>
        : {};
    const keys: string[] = [];
    for (const [key, value] of Object.entries(overrides)) {
        if (!Object.hasOwn(parameters, key)) {
            throw new Error(`INTEGRATION_PARAMETER_OVERRIDE_UNKNOWN: '${key}' is not a parameter of this action.`);
        }
        parameters[key] = value;
        keys.push(key);
    }
    inputs.parameters = parameters;
    updated.inputs = inputs;
    return { action: updated, overriddenKeys: keys.sort() };
}
export function unresolvedDynamicParameters(action: PowerAutomateAction): string[] {
    const inputs = action.inputs && typeof action.inputs === "object" && !Array.isArray(action.inputs)
        ? action.inputs as Record<string, unknown>
        : {};
    const parameters = inputs.parameters && typeof inputs.parameters === "object" && !Array.isArray(inputs.parameters)
        ? inputs.parameters as Record<string, unknown>
        : {};
    const dynamic = /TEST_VALUE|\b(?:parameters|triggerBody|triggerOutputs|body|outputs|variables|items|item)\s*\(/;
    return Object.entries(parameters)
        .filter(([, value]) => typeof value === "string" && dynamic.test(value))
        .map(([key]) => key)
        .sort();
}
export function isolateOpenApiAction(action: PowerAutomateAction): { action: PowerAutomateAction; sanitized: ExternalDependency[]; remaining: ExternalDependency[] } {
    const isolated = structuredClone(action);
    const inputs = isolated.inputs && typeof isolated.inputs === "object" && !Array.isArray(isolated.inputs)
        ? isolated.inputs as Record<string, unknown>
        : {};
    const parameters = inputs.parameters && typeof inputs.parameters === "object" && !Array.isArray(inputs.parameters)
        ? inputs.parameters as Record<string, unknown>
        : {};
    const result = sanitizeParameters(parameters);
    inputs.parameters = result.parameters;
    isolated.inputs = inputs;
    return {
        action: isolated,
        sanitized: result.sanitized,
        remaining: findExternalDependencies(isolated),
    };
}