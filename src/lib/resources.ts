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

export interface PowerPageTreeNode {
    id: string;
    name: string | null;
    title: string | null;
    partialUrl: string | null;
    displayOrder: number | null;
    isRoot: boolean;
    children: PowerPageTreeNode[];
}

export interface PowerPagesSiteTree {
    id: string;
    name: string | null;
    pages: PowerPageTreeNode[];
}

export interface PowerPagesOrphanedPage {
    siteId: string;
    page: PowerPageTreeNode;
    parentPageId: string;
}

export interface SolutionAppSummary {
    kind: "canvas" | "model-driven";
    id: string;
    name: string | null;
    uniqueName: string | null;
}

export interface SolutionWebresourceSummary {
    id: string;
    name: string;
    type: number | null;
}

export interface SolutionViewSummary {
    id: string;
    name: string;
    target: string | null;
}

export interface SolutionOptionSetSummary {
    id: string;
    name: string;
    isGlobal: boolean;
    type: string | null;
    options: MetadataRow[];
}

export interface SolutionRoleSummary {
    kind: "field-security-profile" | "role";
    id: string;
    name: string;
}

export interface SolutionBotComponentSummary {
    id: string;
    name: string | null;
}

export interface SolutionBotSummary {
    id: string;
    name: string | null;
    uniqueName: string | null;
    components: SolutionBotComponentSummary[];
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

async function getSolutionComponentIds(solutionId: string, componentType: number): Promise<string[]> {
    const id = guid(solutionId);
    if (!Number.isSafeInteger(componentType) || componentType < 0) {
        throw new Error("componentType must be a non-negative integer.");
    }
    const components = await allPages<MetadataRow>(queryWithFilter(
        "solutioncomponents?$select=objectid,componenttype",
        `_solutionid_value eq ${id} and componenttype eq ${componentType}`,
    ));
    return uniqueIds(components);
}

async function getRowsByIds(
    entitySet: string,
    idField: string,
    select: string,
    ids: readonly string[],
): Promise<MetadataRow[]> {
    const rows: MetadataRow[] = [];
    for (const batch of batches(ids, 20)) {
        const filter = batch.map((id) => `${idField} eq ${guid(id)}`).join(" or ");
        rows.push(...await allPages<MetadataRow>(queryWithFilter(
            `${entitySet}?$select=${select}`,
            filter,
        )));
    }
    const foundIds = new Set(rows
        .map((row) => row[idField])
        .filter((id): id is string => typeof id === "string")
        .map((id) => guid(id)));
    if (ids.some((id) => !foundIds.has(guid(id)))) {
        throw new Error(`Dataverse did not return every requested ${entitySet} row.`);
    }
    return rows;
}

function requiredRecordString(row: MetadataRow, field: string, entity: string): string {
    const value = row[field];
    if (typeof value !== "string" || value === "") {
        throw new Error(`Dataverse ${entity} row is missing '${field}'.`);
    }
    return value;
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

export async function listSolutionApps(solutionId: string): Promise<SolutionAppSummary[]> {
    const [modelDrivenIds, canvasIds] = await Promise.all([
        getSolutionComponentIds(solutionId, 80),
        getSolutionComponentIds(solutionId, 300),
    ]);
    const [modelDrivenRows, canvasRows] = await Promise.all([
        getRowsByIds("appmodules", "appmoduleid", "appmoduleid,name,uniquename", modelDrivenIds),
        getRowsByIds("canvasapps", "canvasappid", "canvasappid,name", canvasIds),
    ]);
    return [
        ...canvasRows.map((row): SolutionAppSummary => ({
            kind: "canvas",
            id: guid(requiredRecordString(row, "canvasappid", "canvas app")),
            name: typeof row.name === "string" ? row.name : null,
            uniqueName: null,
        })),
        ...modelDrivenRows.map((row): SolutionAppSummary => ({
            kind: "model-driven",
            id: guid(requiredRecordString(row, "appmoduleid", "model-driven app")),
            name: typeof row.name === "string" ? row.name : null,
            uniqueName: typeof row.uniquename === "string" ? row.uniquename : null,
        })),
    ].toSorted((left, right) =>
        left.kind.localeCompare(right.kind) ||
        (left.name ?? "").localeCompare(right.name ?? "") ||
        left.id.localeCompare(right.id));
}

export type SolutionAppInspection =
    | {
        kind: "canvas";
        app: { id: string; name: string | null; displayName: string | null; status: unknown };
    }
    | {
        kind: "model-driven";
        app: { id: string; name: string | null; uniqueName: string | null };
        sitemap: string | null;
        appElements: MetadataRow[];
        appSettings: MetadataRow[];
    };

export async function inspectSolutionApp(
    appId: string,
    kind: "canvas" | "model-driven",
): Promise<SolutionAppInspection> {
    const id = guid(appId);
    if (kind === "model-driven") {
        const [appResult, appElements, appSettings] = await Promise.all([
            dv<MetadataRow>(`appmodules(${id})?$select=appmoduleid,name,uniquename,appmodulexmlmanaged`),
            allPages<MetadataRow>(queryWithFilter(
                "appelements?$select=appelementid,name,objectid,uniquename,_parentappmoduleid_value",
                `_parentappmoduleid_value eq ${id}`,
            )),
            allPages<MetadataRow>(queryWithFilter(
                "appsettings?$select=appsettingid,displayname,_settingdefinitionid_value,value,_parentappmoduleid_value",
                `_parentappmoduleid_value eq ${id}`,
            )),
        ]);
        const app = appResult.body;
        return {
            kind,
            app: {
                id: guid(requiredRecordString(app, "appmoduleid", "model-driven app")),
                name: typeof app.name === "string" ? app.name : null,
                uniqueName: typeof app.uniquename === "string" ? app.uniquename : null,
            },
            sitemap: typeof app.appmodulexmlmanaged === "string" ? app.appmodulexmlmanaged : null,
            appElements,
            appSettings,
        };
    }
    if (kind !== "canvas") {
        throw new Error("App kind must be 'canvas' or 'model-driven'.");
    }
    const app = (await dv<MetadataRow>(
        `canvasapps(${id})?$select=canvasappid,name,displayname,status`,
    )).body;
    return {
        kind,
        app: {
            id: guid(requiredRecordString(app, "canvasappid", "canvas app")),
            name: typeof app.name === "string" ? app.name : null,
            displayName: typeof app.displayname === "string" ? app.displayname : null,
            status: app.status,
        },
    };
}

export async function listSolutionWebresources(solutionId: string): Promise<SolutionWebresourceSummary[]> {
    const ids = await getSolutionComponentIds(solutionId, 61);
    const rows = await getRowsByIds(
        "webresourceset",
        "webresourceid",
        "webresourceid,name,webresourcetype",
        ids,
    );
    return rows.map((row): SolutionWebresourceSummary => ({
        id: guid(requiredRecordString(row, "webresourceid", "webresource")),
        name: requiredRecordString(row, "name", "webresource"),
        type: typeof row.webresourcetype === "number" ? row.webresourcetype : null,
    })).toSorted((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
}

export async function inspectSolutionWebresource(webResourceId: string): Promise<{
    meta: { id: string; name: string; displayName: string | null; type: number | null };
    content: string | null;
}> {
    const id = guid(webResourceId);
    const row = (await dv<MetadataRow>(
        `webresourceset(${id})?$select=webresourceid,name,displayname,webresourcetype,content`,
    )).body;
    if (!("content" in row)) {
        throw new Error("Dataverse webresource response did not include content.");
    }
    return {
        meta: {
            id: guid(requiredRecordString(row, "webresourceid", "webresource")),
            name: requiredRecordString(row, "name", "webresource"),
            displayName: typeof row.displayname === "string" ? row.displayname : null,
            type: typeof row.webresourcetype === "number" ? row.webresourcetype : null,
        },
        content: typeof row.content === "string" ? row.content : null,
    };
}

export async function listSolutionViews(solutionId: string): Promise<SolutionViewSummary[]> {
    const ids = await getSolutionComponentIds(solutionId, 26);
    const rows = await getRowsByIds(
        "savedqueries",
        "savedqueryid",
        "savedqueryid,name,returnedtypecode",
        ids,
    );
    return rows.map((row): SolutionViewSummary => ({
        id: guid(requiredRecordString(row, "savedqueryid", "saved query")),
        name: requiredRecordString(row, "name", "saved query"),
        target: typeof row.returnedtypecode === "string" ? row.returnedtypecode : null,
    })).toSorted((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
}

export async function listSolutionOptionSets(solutionId: string): Promise<SolutionOptionSetSummary[]> {
    const ids = await getSolutionComponentIds(solutionId, 9);
    const results: SolutionOptionSetSummary[] = [];
    for (const batch of batches(ids, 20)) {
        const batchResults = await Promise.all(batch.map(async (optionSetId) => {
            const row = (await dv<MetadataRow>(
                `GlobalOptionSetDefinitions(${optionSetId})?$Select=MetadataId,Name,IsGlobal,OptionSetType,Options`,
            )).body;
            if (typeof row.MetadataId !== "string" || guid(row.MetadataId) !== optionSetId) {
                throw new Error("Dataverse returned an optionset with an unexpected metadata id.");
            }
            if (typeof row.IsGlobal !== "boolean" || !Array.isArray(row.Options) ||
                !row.Options.every(isRecord)) {
                throw new Error("Dataverse returned incomplete global optionset metadata.");
            }
            return {
                id: optionSetId,
                name: requiredRecordString(row, "Name", "global optionset"),
                isGlobal: row.IsGlobal,
                type: typeof row.OptionSetType === "string" ? row.OptionSetType : null,
                options: row.Options,
            };
        }));
        results.push(...batchResults);
    }
    return results.toSorted((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
}

export async function listSolutionRoles(solutionId: string): Promise<SolutionRoleSummary[]> {
    const [roleIds, profileIds] = await Promise.all([
        getSolutionComponentIds(solutionId, 20),
        getSolutionComponentIds(solutionId, 70),
    ]);
    const [roles, profiles] = await Promise.all([
        getRowsByIds("roles", "roleid", "roleid,name", roleIds),
        getRowsByIds("fieldsecurityprofiles", "fieldsecurityprofileid", "fieldsecurityprofileid,name", profileIds),
    ]);
    return [
        ...profiles.map((row): SolutionRoleSummary => ({
            kind: "field-security-profile",
            id: guid(requiredRecordString(row, "fieldsecurityprofileid", "field security profile")),
            name: requiredRecordString(row, "name", "field security profile"),
        })),
        ...roles.map((row): SolutionRoleSummary => ({
            kind: "role",
            id: guid(requiredRecordString(row, "roleid", "security role")),
            name: requiredRecordString(row, "name", "security role"),
        })),
    ].toSorted((left, right) =>
        left.kind.localeCompare(right.kind) ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id));
}

export async function listSolutionBots(solutionId: string): Promise<SolutionBotSummary[]> {
    const [botIds, componentIds] = await Promise.all([
        getSolutionComponentIds(solutionId, 10218),
        getSolutionComponentIds(solutionId, 10219),
    ]);
    const [botRows, componentRows] = await Promise.all([
        getRowsByIds("bots", "botid", "botid,name,schemaname", botIds),
        getRowsByIds("botcomponents", "botcomponentid", "botcomponentid,name,_parentbotid_value", componentIds),
    ]);
    const bots = new Map(botRows.map((row) => {
        const id = guid(requiredRecordString(row, "botid", "bot"));
        return [id, {
            id,
            name: typeof row.name === "string" ? row.name : null,
            uniqueName: typeof row.schemaname === "string"
                ? row.schemaname
                : typeof row.name === "string"
                    ? row.name
                    : null,
            components: [] as SolutionBotComponentSummary[],
        }];
    }));
    for (const row of componentRows) {
        const botId = typeof row._parentbotid_value === "string" ? guid(row._parentbotid_value) : "";
        const bot = bots.get(botId);
        if (!bot) {
            throw new Error("Dataverse returned a bot component without a bot in the solution.");
        }
        bot.components.push({
            id: guid(requiredRecordString(row, "botcomponentid", "bot component")),
            name: typeof row.name === "string" ? row.name : null,
        });
    }
    for (const bot of bots.values()) {
        bot.components.sort((left, right) =>
            (left.name ?? "").localeCompare(right.name ?? "") || left.id.localeCompare(right.id));
    }
    return [...bots.values()].toSorted((left, right) =>
        (left.name ?? "").localeCompare(right.name ?? "") || left.id.localeCompare(right.id));
}

function comparePageNodes(left: PowerPageTreeNode, right: PowerPageTreeNode): number {
    const leftOrder = left.displayOrder ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = right.displayOrder ?? Number.MAX_SAFE_INTEGER;
    return leftOrder - rightOrder ||
        (left.title ?? "").localeCompare(right.title ?? "") ||
        (left.name ?? "").localeCompare(right.name ?? "") ||
        left.id.localeCompare(right.id);
}

function parsePageContent(value: unknown, pageId: string): MetadataRow {
    if (typeof value !== "string") {
        throw new Error(`Power Pages component '${pageId}' has no JSON page content.`);
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(value);
    } catch {
        throw new Error(`Power Pages component '${pageId}' has invalid page content JSON.`);
    }
    if (!isRecord(parsed)) {
        throw new Error(`Power Pages component '${pageId}' page content must be an object.`);
    }
    return parsed;
}

function optionalContentString(content: MetadataRow, key: string): string | null {
    const value = content[key];
    if (value === undefined || value === null || value === "") {
        return null;
    }
    if (typeof value !== "string") {
        throw new Error(`Power Pages page content field '${key}' must be a string.`);
    }
    return value;
}

export async function listPowerPagesTree(solutionId: string): Promise<{
    sites: PowerPagesSiteTree[];
    orphanedPages: PowerPagesOrphanedPage[];
}> {
    const id = guid(solutionId);
    const siteComponents = await allPages<MetadataRow>(queryWithFilter(
        "solutioncomponents?$select=objectid,componenttype",
        `_solutionid_value eq ${id} and componenttype eq 10414`,
    ));
    const siteIds = uniqueIds(siteComponents);
    if (siteIds.length === 0) {
        return { sites: [], orphanedPages: [] };
    }

    const siteRows: MetadataRow[] = [];
    for (const batch of batches(siteIds, 20)) {
        const filter = batch.map((siteId) => `powerpagesiteid eq ${siteId}`).join(" or ");
        siteRows.push(...await allPages<MetadataRow>(queryWithFilter(
            "powerpagesites?$select=powerpagesiteid,name",
            filter,
        )));
    }
    const sitesById = new Map(siteRows.map((site) => [
        typeof site.powerpagesiteid === "string" ? guid(site.powerpagesiteid) : "",
        site,
    ]));
    const missingSites = siteIds.filter((siteId) => !sitesById.has(siteId));
    if (missingSites.length > 0) {
        throw new Error("Dataverse did not return metadata for every Power Pages site in the solution.");
    }

    const sites: PowerPagesSiteTree[] = [];
    const orphanedPages: PowerPagesOrphanedPage[] = [];
    for (const siteId of siteIds) {
        const site = sitesById.get(siteId);
        if (!site) {
            throw new Error("Dataverse returned an incomplete Power Pages site result.");
        }
        const components = await allPages<MetadataRow>(queryWithFilter(
            "powerpagecomponents?$select=powerpagecomponentid,name,powerpagecomponenttype,content,_powerpagesiteid_value",
            `_powerpagesiteid_value eq ${siteId} and powerpagecomponenttype eq 2`,
        ));
        const pageById = new Map<string, { node: PowerPageTreeNode; parentPageId: string | null }>();
        for (const component of components) {
            if (typeof component.powerpagecomponentid !== "string") {
                throw new Error("Dataverse returned a Power Pages component without an id.");
            }
            const pageId = guid(component.powerpagecomponentid);
            if (pageById.has(pageId)) {
                throw new Error("Dataverse returned a duplicate Power Pages page id.");
            }
            const content = parsePageContent(component.content, pageId);
            const parentValue = optionalContentString(content, "parentpageid");
            const parentPageId = parentValue ? guid(parentValue) : null;
            const displayOrder = content.displayorder;
            if (displayOrder !== undefined && displayOrder !== null &&
                (typeof displayOrder !== "number" || !Number.isFinite(displayOrder))) {
                throw new Error("Power Pages page content field 'displayorder' must be a finite number.");
            }
            pageById.set(pageId, {
                node: {
                    id: pageId,
                    name: typeof component.name === "string" ? component.name : null,
                    title: optionalContentString(content, "title"),
                    partialUrl: optionalContentString(content, "partialurl"),
                    displayOrder: typeof displayOrder === "number" ? displayOrder : null,
                    isRoot: content.isroot === true,
                    children: [],
                },
                parentPageId,
            });
        }

        for (const [pageId, entry] of pageById) {
            const visited = new Set<string>([pageId]);
            let cursor = entry.parentPageId;
            while (cursor && pageById.has(cursor)) {
                if (visited.has(cursor)) {
                    throw new Error("Power Pages page hierarchy contains a cycle.");
                }
                visited.add(cursor);
                cursor = pageById.get(cursor)?.parentPageId ?? null;
            }
        }

        const pages: PowerPageTreeNode[] = [];
        for (const entry of pageById.values()) {
            const { parentPageId, node } = entry;
            if (!parentPageId) {
                pages.push(node);
                continue;
            }
            const parent = pageById.get(parentPageId);
            if (parent) {
                parent.node.children.push(node);
                continue;
            }
            orphanedPages.push({ siteId, page: node, parentPageId });
        }
        const sortTree = (nodes: PowerPageTreeNode[]): void => {
            nodes.sort(comparePageNodes);
            for (const node of nodes) {
                sortTree(node.children);
            }
        };
        sortTree(pages);
        sites.push({
            id: siteId,
            name: typeof site.name === "string" ? site.name : null,
            pages,
        });
    }
    return { sites, orphanedPages };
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