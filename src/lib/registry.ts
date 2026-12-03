export type RegistryEntry = {
    type: number;
    kind: string;
    label: string;
    entitySet?: string;
    idField?: string;
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordString(value: unknown): string | undefined {
    return typeof value === "string" && value.length > 0 ? value : undefined;
}

function localizedLabel(value: unknown): string | undefined {
    if (!isRecord(value)) {
        return undefined;
    }

    const userLabel = value.UserLocalizedLabel;
    if (isRecord(userLabel)) {
        const label = recordString(userLabel.Label);
        if (label) {
            return label;
        }
    }

    if (Array.isArray(value.LocalizedLabels)) {
        for (const localized of value.LocalizedLabels) {
            if (isRecord(localized)) {
                const label = recordString(localized.Label);
                if (label) {
                    return label;
                }
            }
        }
    }

    return undefined;
}

function kindFromLabel(label: string): string {
    const words = label.match(/[a-zA-Z0-9]+/g) ?? [];
    return words
        .map((word, index) => {
            const lower = word.toLowerCase();
            return index === 0
                ? lower
                : `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`;
        })
        .join("");
}

const entries: RegistryEntry[] = [
    { type: 1, kind: "table", label: "Entity/Table" }, { type: 2, kind: "column", label: "Attribute/Column" }, { type: 9, kind: "optionSet", label: "Option Set" },
    { type: 24, kind: "form", label: "Form" }, { type: 26, kind: "view", label: "Saved Query/View" }, { type: 29, kind: "workflow", label: "Workflow/Process", entitySet: "workflows", idField: "workflowid" },
    { type: 60, kind: "systemForm", label: "System Form" }, { type: 61, kind: "webResource", label: "Web Resource", entitySet: "webresourceset", idField: "webresourceid" },
    { type: 62, kind: "siteMap", label: "Site Map" }, { type: 80, kind: "modelDrivenApp", label: "Model-driven App" }, { type: 91, kind: "pluginAssembly", label: "Plugin Assembly" },
    { type: 92, kind: "pluginStep", label: "SDK Message Processing Step" }, { type: 300, kind: "canvasApp", label: "Canvas App" }, { type: 371, kind: "connector", label: "Connector" },
    { type: 372, kind: "connectionReference", label: "Connection Reference", entitySet: "connectionreferences", idField: "connectionreferenceid" }, { type: 380, kind: "environmentVariableDefinition", label: "Environment Variable Definition" },
    { type: 381, kind: "environmentVariableValue", label: "Environment Variable Value" }
];
export const registry = new Map(entries.map(x => [x.type, x]));

export function buildComponentTypeRegistry(
    componentTypeOptions: readonly JsonRecord[],
    entityDefinitions: readonly JsonRecord[],
): Map<number, RegistryEntry> {
    const result = new Map(registry);
    const optionLabels = new Map<number, string>();

    for (const option of componentTypeOptions) {
        const type = option.Value;
        const label = localizedLabel(option.Label);
        if (typeof type === "number" && Number.isSafeInteger(type) && label) {
            optionLabels.set(type, label);
        }
    }

    for (const entity of entityDefinitions) {
        const type = entity.ObjectTypeCode;
        const logicalName = recordString(entity.LogicalName);
        if (typeof type !== "number" || !Number.isSafeInteger(type) || result.has(type)) {
            continue;
        }

        const entitySet = recordString(entity.EntitySetName);
        const idField = recordString(entity.PrimaryIdAttribute);
        const knownAlias = [...result.values()].find((entry) => (
            (entitySet && entry.entitySet === entitySet)
            || (idField && entry.idField === idField)
        ));
        const label = knownAlias?.label ?? localizedLabel(entity.DisplayName) ?? optionLabels.get(type) ?? logicalName;
        if (!label) {
            continue;
        }

        const kind = knownAlias?.kind ?? logicalName ?? kindFromLabel(label);
        const entry: RegistryEntry = { type, kind, label };
        const resolvedEntitySet = entitySet ?? knownAlias?.entitySet;
        const resolvedIdField = idField ?? knownAlias?.idField;
        if (resolvedEntitySet) {
            entry.entitySet = resolvedEntitySet;
        }
        if (resolvedIdField) {
            entry.idField = resolvedIdField;
        }
        result.set(type, entry);
    }

    for (const [type, label] of optionLabels) {
        if (!result.has(type)) {
            result.set(type, { type, kind: kindFromLabel(label), label });
        }
    }

    return result;
}

export const describeType = (type: number) => registry.get(type) ?? { type, kind: "unknown", label: `Unknown (${type})` };