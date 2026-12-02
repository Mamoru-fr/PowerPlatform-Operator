import { allPages } from "./dataverse/paging.js";
import { buildFilter, envFilters, guid, type Filter } from "./dataverse/query.js";
import { dv } from "./dataverse/client.js";
import { OperatorError } from "./core/errors.js";
import { resolveComponentTypeMetadata } from "./solution-explorer.js";
const fields = {
    flow: new Set(["workflowid", "name", "statecode", "statuscode"]),
    solution: new Set(["solutionid", "uniquename", "friendlyname", "ismanaged", "version"]),
    webresource: new Set(["webresourceid", "name", "displayname", "webresourcetype"]),
    component: new Set(["solutioncomponentid", "solutionid", "objectid", "componenttype"])
};
const q = (base: string, filters: string, order?: string) => `${base}${filters ? `&$filter=${encodeURIComponent(filters)}` : ""}${order ? `&$orderby=${order}` : ""}`;
export async function listResource(kind: keyof typeof fields) {
    const extra = envFilters(fields[kind]);
    if ((kind === "component" || kind === "webresource") && extra.length === 0 && process.env.ALLOW_GLOBAL_SCAN !== "YES")
        throw new Error(`Global ${kind} scan blocked. Add a WHERE_ filter or set ALLOW_GLOBAL_SCAN=YES.`);
    if (kind === "flow") {
        const f: Filter[] = [{ field: "category", op: "eq", value: 5 }, ...extra];
        return allPages<Record<string, unknown>>(q("workflows?$select=workflowid,name,statecode,statuscode,modifiedon", buildFilter(f, new Set([...fields.flow, "category"])), "modifiedon desc"));
    }
    if (kind === "solution")
        return allPages<Record<string, unknown>>(q("solutions?$select=solutionid,uniquename,friendlyname,ismanaged,version,modifiedon", buildFilter(extra, fields.solution), "modifiedon desc"));
    if (kind === "webresource")
        return allPages<Record<string, unknown>>(q("webresourceset?$select=webresourceid,name,displayname,webresourcetype,modifiedon", buildFilter(extra, fields.webresource), "modifiedon desc"));
    const componentFilters = extra.map(f => f.field === "solutionid" ? { ...f, field: "_solutionid_value" } : f);
    const componentAllowed = new Set(["solutioncomponentid", "_solutionid_value", "objectid", "componenttype"]);
    return allPages<Record<string, unknown>>(q("solutioncomponents?$select=solutioncomponentid,_solutionid_value,objectid,componenttype", buildFilter(componentFilters, componentAllowed)));
}
export async function inspectSolution(id: string) {
    return (await dv<Record<string, unknown>>(`solutions(${guid(id)})?$select=solutionid,uniquename,friendlyname,ismanaged,version,modifiedon`)).body;
}

type MetadataRow = Record<string, unknown>;

const componentNameFields = new Map<number, { entitySet: string; idField: string; nameField: string }>([
    [20, { entitySet: "roles", idField: "roleid", nameField: "name" }],
    [24, { entitySet: "systemforms", idField: "formid", nameField: "name" }],
    [26, { entitySet: "savedqueries", idField: "savedqueryid", nameField: "name" }],
    [29, { entitySet: "workflows", idField: "workflowid", nameField: "name" }],
    [60, { entitySet: "systemforms", idField: "formid", nameField: "name" }],
    [61, { entitySet: "webresourceset", idField: "webresourceid", nameField: "name" }],
    [70, { entitySet: "fieldsecurityprofiles", idField: "fieldsecurityprofileid", nameField: "name" }],
    [80, { entitySet: "appmodules", idField: "appmoduleid", nameField: "name" }],
    [300, { entitySet: "canvasapps", idField: "canvasappid", nameField: "name" }],
    [372, { entitySet: "connectionreferences", idField: "connectionreferenceid", nameField: "connectionreferencelogicalname" }],
    [380, { entitySet: "environmentvariabledefinitions", idField: "environmentvariabledefinitionid", nameField: "schemaname" }],
]);

export interface SolutionComponentSummary {
    type: number;
    label: string;
    id: string;
    name: string | null;
    isCustom: boolean | null;
}

export interface SolutionTableSummary {
    logicalName: string;
    displayName: string | null;
    isCustom: boolean;
    ownership: string | null;
    metadataId: string;
}

function isRecord(value: unknown): value is MetadataRow {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function displayLabel(value: unknown): string | null {
    if (!isRecord(value)) {
        return null;
    }
    const userLabel = value.UserLocalizedLabel;
    if (isRecord(userLabel) && typeof userLabel.Label === "string") {
        return userLabel.Label;
    }
    if (Array.isArray(value.LocalizedLabels)) {
        const label = value.LocalizedLabels.find(
            (item) => isRecord(item) && typeof item.Label === "string",
        );
        if (isRecord(label) && typeof label.Label === "string") {
            return label.Label;
        }
    }
    return null;
}

function queryWithFilter(base: string, filter: string): string {
    return `${base}&$filter=${encodeURIComponent(filter)}`;
}

function batches<T>(items: readonly T[], size: number): T[][] {
    return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
        items.slice(index * size, (index + 1) * size));
}

function uniqueIds(rows: readonly MetadataRow[]): string[] {
    return [...new Set(rows
        .map((row) => row.objectid)
        .filter((id): id is string => typeof id === "string")
        .map((id) => guid(id)))];
}

async function entityDefinitionsByMetadataId(metadataIds: readonly string[]): Promise<MetadataRow[]> {
    const rows: MetadataRow[] = [];
    for (const batch of batches(metadataIds, 20)) {
        const filter = batch.map((id) => `MetadataId eq ${id}`).join(" or ");
        rows.push(...await allPages<MetadataRow>(queryWithFilter(
            "EntityDefinitions?$select=MetadataId,LogicalName,SchemaName,DisplayName,IsCustomEntity,OwnershipType,EntitySetName,PrimaryIdAttribute,PrimaryNameAttribute",
            filter,
        )));
    }
    return rows;
}

export async function listSolutionComponents(
    solutionId: string,
    filters: { componentType?: number; nameContains?: string } = {},
): Promise<SolutionComponentSummary[]> {
    const id = guid(solutionId);
    if (filters.componentType !== undefined &&
        (!Number.isSafeInteger(filters.componentType) || filters.componentType < 0)) {
        throw new Error("componentType must be a non-negative integer.");
    }
    if (filters.nameContains !== undefined &&
        (typeof filters.nameContains !== "string" || filters.nameContains.length > 200)) {
        throw new Error("nameContains must be a string of at most 200 characters.");
    }
    const clauses = [`_solutionid_value eq ${id}`];
    if (filters.componentType !== undefined) {
        clauses.push(`componenttype eq ${filters.componentType}`);
    }
    const components = await allPages<MetadataRow>(queryWithFilter(
        "solutioncomponents?$select=solutioncomponentid,objectid,componenttype",
        clauses.join(" and "),
    ));
    if (components.length === 0) {
        return [];
    }

    const componentTypes = components.map((component) => Number(component.componenttype));
    if (componentTypes.some((type) => !Number.isSafeInteger(type) || type < 0)) {
        throw new Error("Dataverse returned a solution component with an invalid componenttype.");
    }
    const { componentTypes: typeRegistry, entityDefinitions } =
        await resolveComponentTypeMetadata(componentTypes);
    const entityByType = new Map<number, MetadataRow>();
    for (const entity of entityDefinitions) {
        if (typeof entity.ObjectTypeCode === "number") {
            entityByType.set(entity.ObjectTypeCode, entity);
        }
    }

    const namesById = new Map<string, string>();
    const customById = new Map<string, boolean>();
    const tableIds = uniqueIds(components.filter((row) => Number(row.componenttype) === 1));
    if (tableIds.length > 0) {
        for (const table of await entityDefinitionsByMetadataId(tableIds)) {
            if (typeof table.MetadataId === "string") {
                const tableId = guid(table.MetadataId);
                if (typeof table.LogicalName === "string") {
                    namesById.set(tableId, table.LogicalName);
                }
                if (typeof table.IsCustomEntity === "boolean") {
                    customById.set(tableId, table.IsCustomEntity);
                }
            }
        }
    }

    const optionSetIds = uniqueIds(components.filter((row) => Number(row.componenttype) === 9));
    if (optionSetIds.length > 0) {
        for (const batch of batches(optionSetIds, 20)) {
            const optionSets = await Promise.all(batch.map(async (optionSetId) => (
                await dv<MetadataRow>(
                    `GlobalOptionSetDefinitions(${optionSetId})?$Select=MetadataId,Name`,
                )
            ).body));
            for (const optionSet of optionSets) {
                if (typeof optionSet.MetadataId === "string" && typeof optionSet.Name === "string") {
                    namesById.set(guid(optionSet.MetadataId), optionSet.Name);
                }
            }
        }
    }

    const nameFields = new Map<string, { entitySet: string; idField: string; nameField: string; type: number }>();
    for (const component of components) {
        const type = Number(component.componenttype);
        const knownFields = componentNameFields.get(type);
        if (knownFields) {
            nameFields.set(`${type}`, { ...knownFields, type });
            continue;
        }
        if (type === 1 || type === 2 || type === 9) {
            continue;
        }
        const definition = entityByType.get(type);
        const entry = typeRegistry.get(type);
        const entitySet = typeof definition?.EntitySetName === "string"
            ? definition.EntitySetName
            : entry?.entitySet;
        const idField = typeof definition?.PrimaryIdAttribute === "string"
            ? definition.PrimaryIdAttribute
            : entry?.idField;
        const nameField = typeof definition?.PrimaryNameAttribute === "string"
            ? definition.PrimaryNameAttribute
            : entitySet === "workflows" || entitySet === "webresourceset"
                ? "name"
                : entitySet === "connectionreferences"
                    ? "connectionreferencelogicalname"
                    : undefined;
        const logicalName = definition?.LogicalName;
        const unsupportedIntersect = logicalName === "appaction_appactionrule_classicrules" ||
            logicalName === "botcomponent_workflow" ||
            logicalName === "botcomponent_dvtablesearch";
        if (!entitySet || !idField || !nameField || unsupportedIntersect ||
            !/^[A-Za-z][A-Za-z0-9_]*$/.test(entitySet) ||
            !/^[A-Za-z][A-Za-z0-9_]*$/.test(idField) ||
            !/^[A-Za-z][A-Za-z0-9_]*$/.test(nameField)) {
            continue;
        }
        nameFields.set(`${type}`, { entitySet, idField, nameField, type });
    }

    for (const { entitySet, idField, nameField, type } of nameFields.values()) {
        const ids = uniqueIds(components.filter((row) => Number(row.componenttype) === type));
        for (const batch of batches(ids, 20)) {
            const filter = batch.map((componentId) => `${idField} eq ${componentId}`).join(" or ");
            const rows = await allPages<MetadataRow>(queryWithFilter(
                `${entitySet}?$select=${idField},${nameField}`,
                filter,
            ));
            for (const row of rows) {
                const componentId = row[idField];
                const name = row[nameField];
                if (typeof componentId === "string" && typeof name === "string") {
                    namesById.set(guid(componentId), name);
                }
            }
        }
    }

    const result = components.map((component): SolutionComponentSummary => {
        const type = Number(component.componenttype);
        const objectId = typeof component.objectid === "string" ? component.objectid : "";
        const idKey = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(objectId)
            ? objectId.toLowerCase()
            : objectId;
        const name = namesById.get(idKey) ?? null;
        const isCustom = customById.get(idKey) ?? null;
        return {
            type,
            label: typeRegistry.get(type)?.label ?? `Unknown (${type})`,
            id: objectId,
            name,
            isCustom,
        };
    }).filter((component) => filters.nameContains === undefined ||
        component.name?.toLowerCase().includes(filters.nameContains.toLowerCase()));
    return result;
}

export async function listSolutionTables(solutionId: string): Promise<SolutionTableSummary[]> {
    const id = guid(solutionId);
    const components = await allPages<MetadataRow>(queryWithFilter(
        "solutioncomponents?$select=objectid,componenttype",
        `_solutionid_value eq ${id} and componenttype eq 1`,
    ));
    const metadataIds = uniqueIds(components);
    if (metadataIds.length === 0) {
        return [];
    }
    const tables = await entityDefinitionsByMetadataId(metadataIds);
    const tableById = new Map(tables.map((table) => [
        typeof table.MetadataId === "string" ? guid(table.MetadataId) : "",
        table,
    ]));
    const missingIds = metadataIds.filter((metadataId) => !tableById.has(metadataId));
    if (missingIds.length > 0) {
        throw new Error(`Dataverse table metadata was not found for solution component(s): ${missingIds.join(", ")}.`);
    }
    return tables.map((table): SolutionTableSummary => {
        if (typeof table.MetadataId !== "string" || typeof table.LogicalName !== "string") {
            throw new Error("Dataverse returned incomplete table metadata for a solution component.");
        }
        return {
            logicalName: table.LogicalName,
            displayName: displayLabel(table.DisplayName),
            isCustom: table.IsCustomEntity === true,
            ownership: typeof table.OwnershipType === "string" ? table.OwnershipType : null,
            metadataId: guid(table.MetadataId),
        };
    }).toSorted((left, right) => left.logicalName.localeCompare(right.logicalName));
}

export async function inspectTable(logicalName: string) {
    if (typeof logicalName !== "string" || !/^[A-Za-z][A-Za-z0-9_]*$/.test(logicalName)) {
        throw new Error("Invalid table logical name.");
    }
    const matchingTables = await allPages<MetadataRow>(
        `EntityDefinitions?$select=MetadataId,LogicalName,SchemaName,DisplayName,IsCustomEntity,OwnershipType,EntitySetName,PrimaryIdAttribute,PrimaryNameAttribute` +
        `&$filter=${encodeURIComponent(`LogicalName eq '${logicalName.replace(/'/g, "''")}'`)}`,
    );
    const table = matchingTables[0];
    if (!table) {
        throw new OperatorError("DATAVERSE_NOT_FOUND", `Dataverse table '${logicalName}' was not found.`);
    }
    if (typeof table.MetadataId !== "string") {
        throw new Error(`Dataverse table '${logicalName}' metadata did not include MetadataId.`);
    }
    const metadataId = guid(table.MetadataId);
    const prefix = `EntityDefinitions(${metadataId})`;
    const choiceTypes = ["Picklist", "MultiSelectPicklist", "State", "Status", "Boolean", "EntityName"];
    const [attributes, keys, manyToOneRelationships, oneToManyRelationships, lookups, ...choices] = await Promise.all([
        allPages<MetadataRow>(
            `${prefix}/Attributes`,
        ),
        allPages<MetadataRow>(
            `${prefix}/Keys?$select=MetadataId,SchemaName,KeyAttributes,DisplayName,EntityKeyIndexStatus`,
        ),
        allPages<MetadataRow>(
            `${prefix}/ManyToOneRelationships?$select=MetadataId,SchemaName,ReferencingEntity,ReferencingAttribute,ReferencedEntity,ReferencedAttribute,IsCustomRelationship,ReferencingEntityNavigationPropertyName`,
        ),
        allPages<MetadataRow>(
            `${prefix}/OneToManyRelationships?$select=MetadataId,SchemaName,ReferencingEntity,ReferencingAttribute,ReferencedEntity,ReferencedAttribute,IsCustomRelationship,ReferencingEntityNavigationPropertyName`,
        ),
        allPages<MetadataRow>(
            `${prefix}/Attributes/Microsoft.Dynamics.CRM.LookupAttributeMetadata`,
        ),
        ...choiceTypes.map((type) => allPages<MetadataRow>(
            `${prefix}/Attributes/Microsoft.Dynamics.CRM.${type}AttributeMetadata?$expand=OptionSet,GlobalOptionSet`,
        )),
    ]);

    const alreadyQueried = new Set([
        "LookupAttributeMetadata",
        ...choiceTypes.map((type) => `${type}AttributeMetadata`),
    ]);
    const additionalTypes = new Set<string>();
    for (const attribute of attributes) {
        const type = attribute["@odata.type"];
        if (type === undefined) {
            continue;
        }
        if (typeof type !== "string" || !/^#Microsoft\.Dynamics\.CRM\.[A-Za-z]+AttributeMetadata$/.test(type)) {
            throw new Error("Dataverse returned an invalid attribute metadata type.");
        }
        const name = type.slice("#Microsoft.Dynamics.CRM.".length);
        if (name !== "AttributeMetadata" && !alreadyQueried.has(name)) {
            additionalTypes.add(name);
        }
    }
    const typedAttributes = await Promise.all([...additionalTypes].map((type) =>
        allPages<MetadataRow>(`${prefix}/Attributes/Microsoft.Dynamics.CRM.${type}`)));

    const attributesById = new Map<string, MetadataRow>();
    for (const attribute of attributes) {
        if (typeof attribute.MetadataId !== "string") {
            throw new Error("Dataverse returned attribute metadata without MetadataId.");
        }
        attributesById.set(guid(attribute.MetadataId), attribute);
    }
    const optionSetsByKey = new Map<string, MetadataRow>();
    for (const detail of [...lookups, ...choices.flat(), ...typedAttributes.flat()]) {
        if (typeof detail.MetadataId !== "string") {
            throw new Error("Dataverse returned derived attribute metadata without MetadataId.");
        }
        const attributeId = guid(detail.MetadataId);
        const attribute = attributesById.get(attributeId);
        if (!attribute) {
            throw new Error(`Dataverse returned derived metadata for unknown attribute '${attributeId}'.`);
        }
        Object.assign(attribute, detail);
        for (const field of ["OptionSet", "GlobalOptionSet"] as const) {
            const optionSet = detail[field];
            if (isRecord(optionSet)) {
                const key = typeof optionSet.MetadataId === "string"
                    ? guid(optionSet.MetadataId)
                    : `${attributeId}:${field}`;
                optionSetsByKey.set(key, optionSet);
            }
        }
    }
    const optionSets = [...optionSetsByKey.values()];

    return {
        table: {
            logicalName: table.LogicalName,
            schemaName: table.SchemaName ?? null,
            displayName: displayLabel(table.DisplayName),
            isCustom: table.IsCustomEntity === true,
            ownership: table.OwnershipType ?? null,
            metadataId,
            entitySetName: table.EntitySetName ?? null,
            primaryIdAttribute: table.PrimaryIdAttribute ?? null,
            primaryNameAttribute: table.PrimaryNameAttribute ?? null,
        },
        attributes,
        keys,
        manyToOneRelationships,
        oneToManyRelationships,
        optionSets,
    };
}

const normalize = (resourceType: string, row: Record<string, unknown>) => ({ resourceType, id: row.workflowid ?? row.solutionid ?? row.webresourceid, name: row.name ?? row.friendlyname ?? row.displayname ?? row.uniquename, modifiedOn: row.modifiedon ?? null, logicalName: row.uniquename ?? null, raw: row });
export async function searchAll(term: string) {
    const saved = { ...process.env };
    const out: Record<string, unknown[]> = {};
    try {
        process.env.WHERE_NAME_CONTAINS = term;
        out.flows = await listResource("flow");
        delete process.env.WHERE_NAME_CONTAINS;
        process.env.WHERE_FRIENDLYNAME_CONTAINS = term;
        out.solutions = await listResource("solution");
        delete process.env.WHERE_FRIENDLYNAME_CONTAINS;
        process.env.WHERE_NAME_CONTAINS = term;
        out.webresources = await listResource("webresource");
        return Object.fromEntries(Object.entries(out).map(([k, rows]) => [k, rows.map(row => normalize(k, row as Record<string, unknown>))]));
    }
    finally {
        for (const k of Object.keys(process.env))
            if (k.startsWith("WHERE_"))
                delete process.env[k];
        for (const [k, v] of Object.entries(saved))
            if (v !== undefined)
                process.env[k] = v;
    }
}