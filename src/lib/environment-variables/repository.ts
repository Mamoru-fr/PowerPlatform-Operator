import { allPages } from "../dataverse/paging.js";
import { OperatorError } from "../core/errors.js";

interface DefinitionRow {
    environmentvariabledefinitionid?: string;
    schemaname?: string;
    displayname?: string;
    defaultvalue?: string;
    type?: number;
}
interface ValueRow {
    environmentvariablevalueid?: string;
    _environmentvariabledefinitionid_value?: string;
    value?: string;
    createdon?: string;
}
export interface EnvironmentVariableInfo {
    definitionId: string;
    schemaName: string;
    displayName: string;
    type?: number;
    defaultValue: string;
    currentValue: string;
    effectiveValue: string;
    valueId?: string;
}
export async function listEnvironmentVariables(): Promise<EnvironmentVariableInfo[]> {
    const [definitions, values] = await Promise.all([
        allPages<DefinitionRow>("environmentvariabledefinitions?$select=environmentvariabledefinitionid,schemaname,displayname,defaultvalue,type"),
        allPages<ValueRow>("environmentvariablevalues?$select=environmentvariablevalueid,_environmentvariabledefinitionid_value,value,createdon"),
    ]);
    const byDefinition = new Map<string, ValueRow[]>();
    for (const value of values) {
        const id = value._environmentvariabledefinitionid_value?.toLowerCase();
        if (!id) continue;
        const list = byDefinition.get(id) ?? [];
        list.push(value);
        byDefinition.set(id, list);
    }
    return definitions.map((definition) => {
        const id = definition.environmentvariabledefinitionid ?? "";
        const candidates = [...(byDefinition.get(id.toLowerCase()) ?? [])]
            .toSorted((a, b) => String(b.createdon ?? "").localeCompare(String(a.createdon ?? "")));
        const selected = candidates.find((item) => item.value !== undefined && item.value !== null);
        const currentValue = selected?.value ?? "";
        const defaultValue = definition.defaultvalue ?? "";
        return {
            definitionId: id,
            schemaName: definition.schemaname ?? "",
            displayName: definition.displayname ?? "",
            type: definition.type,
            defaultValue,
            currentValue,
            effectiveValue: currentValue || defaultValue,
            ...(selected?.environmentvariablevalueid ? { valueId: selected.environmentvariablevalueid } : {}),
        };
    }).toSorted((a, b) => a.schemaName.localeCompare(b.schemaName));
}
export async function resolveEnvironmentVariable(schemaName: string): Promise<EnvironmentVariableInfo> {
    const match = (await listEnvironmentVariables()).find((item) => item.schemaName.toLowerCase() === schemaName.toLowerCase());
    if (!match) throw new OperatorError("ENVIRONMENT_VARIABLE_NOT_FOUND", `No environment variable matches schema name '${schemaName}'.`);
    if (!match.effectiveValue) throw new OperatorError("ENVIRONMENT_VARIABLE_VALUE_MISSING", `'${schemaName}' has no current or default value.`);
    return match;
}