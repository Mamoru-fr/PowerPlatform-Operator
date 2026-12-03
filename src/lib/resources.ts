import { allPages } from "./dataverse/paging.js";
import { buildFilter, envFilters, guid, type Filter } from "./dataverse/query.js";
import { dv } from "./dataverse/client.js";
import type { DvResult } from "./dataverse/client.js";
import { OperatorError } from "./core/errors.js";
import { isGuid } from "./core/identifiers.js";
import { resolveComponentTypeMetadata } from "./solution-explorer.js";
import type { TokenProvider } from "./auth/token-provider.js";
const fields = {
    flow: new Set(["workflowid", "name", "statecode", "statuscode"]),
    solution: new Set(["solutionid", "uniquename", "friendlyname", "ismanaged", "version"]),
    webresource: new Set(["webresourceid", "name", "displayname", "webresourcetype"]),
    component: new Set(["solutioncomponentid", "solutionid", "objectid", "componenttype"])
};
const q = (base: string, filters: string, order?: string) => `${base}${filters ? `&$filter=${encodeURIComponent(filters)}` : ""}${order ? `&$orderby=${order}` : ""}`;
function dvWithProvider<T>(
    path: string,
    init?: RequestInit,
    tokenProvider?: TokenProvider,
): Promise<DvResult<T>> {
    if (tokenProvider === undefined) {
        return init === undefined ? dv<T>(path) : dv<T>(path, init);
    }
    return dv<T>(path, init ?? {}, { tokenProvider });
}

function allPagesWithProvider<T>(
    path: string,
    maxItems?: number,
    tokenProvider?: TokenProvider,
): Promise<T[]> {
    if (tokenProvider === undefined) {
        return maxItems === undefined ? allPages<T>(path) : allPages<T>(path, maxItems);
    }
    return allPages<T>(path, maxItems, { tokenProvider });
}

function isDeterministicDataverseRejection(error: unknown): boolean {
    if (!(error instanceof OperatorError)) {
        return false;
    }
    if (error.code === "DATAVERSE_NOT_FOUND" || error.code === "DATAVERSE_ETAG_CONFLICT") {
        return true;
    }
    const status = /^DATAVERSE_HTTP_(\d{3})$/.exec(error.code)?.[1];
    return status !== undefined && Number(status) >= 400 && Number(status) < 500 && Number(status) !== 408;
}

async function dispatchPossiblyAmbiguousWrite<T>(operation: string, dispatch: () => Promise<T>): Promise<T> {
    try {
        return await dispatch();
    } catch (error: unknown) {
        if (isDeterministicDataverseRejection(error)) {
            throw error;
        }
        throw new OperatorError(
            "WRITE_RESULT_UNCERTAIN",
            `The ${operation} may have succeeded. Verify the result before retrying.`,
        );
    }
}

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
export async function inspectSolution(id: string, tokenProvider?: TokenProvider) {
    return (await dvWithProvider<Record<string, unknown>>(
        `solutions(${guid(id)})?$select=solutionid,uniquename,friendlyname,ismanaged,version,modifiedon`,
        undefined,
        tokenProvider,
    )).body;
}

export interface SolutionCreateInput {
    uniquename: string;
    friendlyName: string;
    publisherId: string;
    version?: string;
}

export interface SolutionComponentWriteInput {
    solutionId: string;
    componentType: number;
    objectId: string;
}

export interface SolutionComponentAddInput extends SolutionComponentWriteInput {
    addRequiredComponents?: boolean;
}

export interface SolutionComponentPublishResult {
    requested: true;
    warning: string;
}

export async function publishSolutionComponent(
    input: unknown,
    tokenProvider: TokenProvider,
): Promise<SolutionComponentPublishResult> {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new OperatorError("COMPONENT_PUBLISH_INVALID_INPUT", "Provide exactly one supported component and acknowledge the shared layer.");
    }
    const request = input as Record<string, unknown>;
    if (Object.keys(request).some(key => !["kind", "identifier", "acknowledgeSharedUnmanagedLayer"].includes(key))
        || request.acknowledgeSharedUnmanagedLayer !== true
        || typeof request.identifier !== "string") {
        throw new OperatorError("COMPONENT_PUBLISH_INVALID_INPUT", "Provide exactly one supported component and acknowledge the shared layer.");
    }
    let fragment: string;
    if (request.kind === "table" || request.kind === "optionset") {
        if (!/^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(request.identifier)) {
            throw new OperatorError("COMPONENT_PUBLISH_INVALID_INPUT", "The component name must be a valid logical name.");
        }
        fragment = request.kind === "table"
            ? `<entities><entity>${request.identifier}</entity></entities>`
            : `<optionsets><optionset>${request.identifier}</optionset></optionsets>`;
    } else if (request.kind === "dashboard" || request.kind === "webresource") {
        let id: string;
        try {
            id = guid(request.identifier);
            if (id === "00000000-0000-0000-0000-000000000000") throw new Error("Empty GUID.");
        } catch {
            throw new OperatorError("COMPONENT_PUBLISH_INVALID_INPUT", "The component ID must be a non-empty GUID.");
        }
        fragment = request.kind === "dashboard"
            ? `<dashboards><dashboard>${id}</dashboard></dashboards>`
            : `<webresources><webresource>${id}</webresource></webresources>`;
    } else {
        throw new OperatorError("COMPONENT_PUBLISH_INVALID_INPUT", "Supported kinds are table, optionset, dashboard and webresource.");
    }
    await dispatchPossiblyAmbiguousWrite("component publication", async () => {
        try {
            return await dv("PublishXml", {
                method: "POST",
                body: JSON.stringify({ ParameterXml: `<importexportxml>${fragment}</importexportxml>` }),
            }, { tokenProvider });
        } catch (error: unknown) {
            if (error instanceof OperatorError && isDeterministicDataverseRejection(error)) {
                throw new OperatorError(error.code, "Dataverse rejected the component publication; details withheld.");
            }
            throw error;
        }
    });
    return {
        requested: true,
        warning: request.kind === "table"
            ? "Unmanaged customizations are shared; publishing a table includes associated attributes, ribbons and forms."
            : "Unmanaged customizations are shared across solutions; this does not isolate a solution.",
    };
}

function requiredGuid(value: unknown, name: string): string {
    if (typeof value !== "string") throw new Error(`${name} must be a GUID.`);
    return guid(value);
}

function requiredPostWriteGuid(value: unknown, name: string, operation: string): string {
    try {
        return requiredGuid(value, name);
    } catch {
        throw new OperatorError(
            "WRITE_RESULT_UNCERTAIN",
            `The ${operation} may have succeeded, but Dataverse did not return a valid ${name}. Verify the result before retrying.`,
        );
    }
}

function componentWriteInput(input: SolutionComponentWriteInput): SolutionComponentWriteInput {
    const solutionId = requiredGuid(input?.solutionId, "solutionId");
    const objectId = requiredGuid(input?.objectId, "objectId");
    if (!Number.isInteger(input?.componentType) || input.componentType < 0 || input.componentType > 2147483647) {
        throw new Error("componentType must be a non-negative Int32.");
    }
    return { solutionId, objectId, componentType: input.componentType };
}

async function unmanagedSolutionName(solutionId: string, tokenProvider?: TokenProvider): Promise<string> {
    const solution = await inspectSolution(solutionId, tokenProvider);
    if (!solution || solution.ismanaged !== false) {
        throw new Error("Solution must be explicitly unmanaged.");
    }
    if (typeof solution.uniquename !== "string" || !solution.uniquename.trim()) {
        throw new Error("Solution unique name is missing.");
    }
    return solution.uniquename;
}

export async function createSolution(
    input: SolutionCreateInput,
    tokenProvider?: TokenProvider,
): Promise<{ solutionId: string }> {
    if (typeof input?.uniquename !== "string" || !/^[A-Za-z][A-Za-z0-9_]*$/.test(input.uniquename)) {
        throw new Error("uniquename must start with a letter and contain only letters, numbers and underscores.");
    }
    if (typeof input.friendlyName !== "string" || !input.friendlyName.trim()) {
        throw new Error("friendlyName is required.");
    }
    const publisherId = requiredGuid(input.publisherId, "publisherId");
    if (input.version !== undefined && (typeof input.version !== "string" || !/^\d+(?:\.\d+){1,3}$/.test(input.version))) {
        throw new Error("version must contain two to four numeric parts.");
    }
    const { body } = await dispatchPossiblyAmbiguousWrite(
        "solution create",
        () => dvWithProvider<{ solutionid?: unknown }>("solutions?$select=solutionid", {
            method: "POST",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify({
                uniquename: input.uniquename,
                friendlyname: input.friendlyName,
                "publisherid@odata.bind": `/publishers(${publisherId})`,
                ...(input.version !== undefined ? { version: input.version } : {}),
            }),
        }, tokenProvider),
    );
    return {
        solutionId: requiredPostWriteGuid(body?.solutionid, "created solutionid", "solution create"),
    };
}

export async function addSolutionComponent(
    input: SolutionComponentAddInput,
    tokenProvider?: TokenProvider,
): Promise<{ solutioncomponentid: string }> {
    const component = componentWriteInput(input);
    if (input.addRequiredComponents !== undefined && typeof input.addRequiredComponents !== "boolean") {
        throw new Error("addRequiredComponents must be a boolean.");
    }
    const solutionName = await unmanagedSolutionName(component.solutionId, tokenProvider);
    const { body } = await dispatchPossiblyAmbiguousWrite(
        "solution component add",
        () => dvWithProvider<{ id?: unknown }>("AddSolutionComponent", {
            method: "POST",
            body: JSON.stringify({
                ComponentId: component.objectId,
                ComponentType: component.componentType,
                SolutionUniqueName: solutionName,
                AddRequiredComponents: input.addRequiredComponents ?? false,
            }),
        }, tokenProvider),
    );
    return {
        solutioncomponentid: requiredPostWriteGuid(body?.id, "solution component id", "solution component add"),
    };
}

export async function removeSolutionComponent(
    input: SolutionComponentWriteInput,
    tokenProvider?: TokenProvider,
): Promise<{ ok: true }> {
    const component = componentWriteInput(input);
    const solutionName = await unmanagedSolutionName(component.solutionId, tokenProvider);
    const filter = buildFilter([
        { field: "_solutionid_value", op: "eq", value: component.solutionId },
        { field: "objectid", op: "eq", value: component.objectId },
        { field: "componenttype", op: "eq", value: component.componentType },
    ], new Set(["_solutionid_value", "objectid", "componenttype"]));
    const componentQuery = q("solutioncomponents?$select=solutioncomponentid", filter);
    const rows = await allPagesWithProvider<Record<string, unknown>>(componentQuery, undefined, tokenProvider);
    if (rows.length !== 1) throw new Error("Expected exactly one matching solution component.");
    requiredGuid(rows[0]?.solutioncomponentid, "solutioncomponentid");
    await dispatchPossiblyAmbiguousWrite(
        "solution component removal",
        () => dvWithProvider("RemoveSolutionComponent", {
            method: "POST",
            body: JSON.stringify({
                // The action uses the underlying object ID, despite the entity property name.
                SolutionComponent: { "@odata.type": "Microsoft.Dynamics.CRM.solutioncomponent", solutioncomponentid: component.objectId },
                ComponentType: component.componentType,
                SolutionUniqueName: solutionName,
            }),
        }, tokenProvider),
    );
    let remaining: Record<string, unknown>[];
    try {
        remaining = await allPagesWithProvider<Record<string, unknown>>(componentQuery, undefined, tokenProvider);
    } catch {
        throw new OperatorError("WRITE_RESULT_UNCERTAIN", "The component removal was requested, but verification failed. Inspect the solution before retrying.");
    }
    if (remaining.length !== 0) {
        throw new OperatorError("WRITE_RESULT_UNCERTAIN", "The component removal was requested, but the component is still present. Inspect the solution before retrying.");
    }
    return { ok: true };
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

export interface WebresourceUploadInput {
    webResourceId: string;
    solutionId: string;
    name: string;
    type: number;
    contentBase64: string;
    acknowledgeSharedUnmanagedLayer: true;
}

export async function uploadWebresource(input: WebresourceUploadInput, tokenProvider: TokenProvider): Promise<{ webResourceId: string; published: false }> {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).some((key) => !["webResourceId", "solutionId", "name", "type", "contentBase64", "acknowledgeSharedUnmanagedLayer"].includes(key))) {
        throw new Error("Invalid upload input.");
    }
    if (typeof input.webResourceId !== "string" || typeof input.solutionId !== "string") throw new Error("Both resource and solution IDs are required.");
    const resourceId = guid(input.webResourceId);
    const targetSolutionId = guid(input.solutionId);
    if (resourceId === "00000000-0000-0000-0000-000000000000" || targetSolutionId === "00000000-0000-0000-0000-000000000000") throw new Error("IDs must not be empty GUIDs.");
    if (typeof input.name !== "string" || input.name.length > 256 || !/^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(input.name) || input.name.split("/").some((part) => part === "" || part === "." || part === "..")) {
        throw new Error("Invalid webresource name.");
    }
    if (!Number.isInteger(input.type) || input.type < 1 || input.type > 12) throw new Error("Invalid webresource type.");
    if (typeof input.contentBase64 !== "string" || input.contentBase64.length > 5_592_408 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.contentBase64) ||
        Buffer.from(input.contentBase64, "base64").toString("base64") !== input.contentBase64) {
        throw new Error("Content must be canonical base64 and at most 4 MiB.");
    }
    if (Buffer.byteLength(input.contentBase64, "base64") > 4 * 1024 * 1024) throw new Error("Content exceeds 4 MiB.");
    if (input.acknowledgeSharedUnmanagedLayer !== true) throw new Error("The shared unmanaged layer must be acknowledged.");

    const solution = await dv<Record<string, unknown>>(
        `solutions(${targetSolutionId})?$select=solutionid,uniquename,ismanaged`, {}, { tokenProvider },
    );
    if (!solution.body || typeof solution.body.solutionid !== "string" ||
        solution.body.solutionid.toLowerCase() !== targetSolutionId || solution.body.ismanaged !== false ||
        typeof solution.body.uniquename !== "string" || !/^[A-Za-z0-9_]+$/.test(solution.body.uniquename)) {
        throw new Error("The specified unmanaged solution could not be verified.");
    }
    let response: DvResult<Record<string, unknown>>;
    try {
        response = await dv<Record<string, unknown>>("webresourceset?$select=webresourceid", {
            method: "POST",
            headers: { "MSCRM.SolutionUniqueName": solution.body.uniquename, Prefer: "return=representation" },
            body: JSON.stringify({ webresourceid: resourceId, name: input.name, webresourcetype: input.type, content: input.contentBase64 }),
        }, { tokenProvider });
    } catch (error: unknown) {
        if (error instanceof OperatorError && (
            error.code === "DATAVERSE_NOT_FOUND" ||
            error.code === "DATAVERSE_ETAG_CONFLICT" ||
            /^DATAVERSE_HTTP_4(?!08)\d\d$/.test(error.code)
        )) {
            throw new OperatorError(error.code, "Dataverse rejected the webresource create request.");
        }
        throw new OperatorError("WEBRESOURCE_CREATE_UNCERTAIN", "The create may have succeeded. Inspect the specified ID before retrying; no publication was attempted.");
    }
    const returnedId = response.body?.webresourceid;
    if (typeof returnedId === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(returnedId) && returnedId.toLowerCase() !== resourceId) {
        throw new OperatorError("WEBRESOURCE_CREATE_UNCERTAIN", `The create may have succeeded with unexpected ID ${returnedId}. Inspect both IDs before retrying; no publication was attempted.`);
    }
    if (response.status !== 201 || typeof returnedId !== "string" || returnedId.toLowerCase() !== resourceId) {
        throw new OperatorError("WEBRESOURCE_CREATE_UNCERTAIN", "The create may have succeeded but its identifier could not be verified. Inspect the specified ID before retrying; no publication was attempted.");
    }
    return { webResourceId: resourceId, published: false };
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

export interface TableRowListResult {
    rows: MetadataRow[];
    count: number;
}

export type TableRowListFilter = Filter;

export interface TableRowListInput {
    entitySet: string;
    select?: string[];
    filter?: TableRowListFilter[];
    top?: number;
}

export interface TableRowGetResult {
    row: MetadataRow;
    etag: string;
}

export interface TableRowWriteResult {
    id: string;
    etag: string;
}

const rowIdentifierPattern = /^[A-Za-z][A-Za-z0-9_]*$/;
const rowEtagPattern = /^(?:W\/)?"[^"\r\n]*"$/;
export const DEFAULT_TABLE_ROW_LIST_TOP = 100;
export const MAX_TABLE_ROW_LIST_TOP = 500;

function requireRowEntitySet(value: unknown): string {
    if (typeof value !== "string" || !rowIdentifierPattern.test(value)) {
        throw new OperatorError("ROW_ENTITY_SET_INVALID", "entitySet must be a valid Dataverse entity-set identifier.");
    }
    return value;
}

function requireRowId(value: unknown): string {
    if (typeof value !== "string") {
        throw new OperatorError("ROW_ID_INVALID", "id must be a GUID.");
    }
    try {
        return guid(value);
    } catch {
        throw new OperatorError("ROW_ID_INVALID", "id must be a GUID.");
    }
}

function requireRowFields(value: unknown): MetadataRow {
    if (!isRecord(value) || Object.keys(value).length === 0) {
        throw new OperatorError("ROW_FIELDS_INVALID", "fields must be a non-empty object.");
    }
    for (const field of Object.keys(value)) {
        if (!rowIdentifierPattern.test(field)) {
            throw new OperatorError("ROW_FIELD_INVALID", `Invalid Dataverse field identifier '${field}'.`);
        }
    }
    return value;
}

function validRowEtag(value: unknown): value is string {
    return typeof value === "string" && rowEtagPattern.test(value.trim());
}

function responseRowEtag(body: unknown, headerEtag: string | null, writeAction?: "create" | "update"): string {
    const bodyEtag = isRecord(body) ? body["@odata.etag"] : undefined;
    if (validRowEtag(bodyEtag)) {
        return bodyEtag.trim();
    }
    if (validRowEtag(headerEtag)) {
        return headerEtag.trim();
    }
    const message = writeAction
        ? `The row ${writeAction} may have succeeded, but Dataverse returned no valid ETag. Verify the row before retrying.`
        : "Dataverse did not return a valid row ETag.";
    throw new OperatorError("ROW_ETAG_MISSING", message);
}

function requireUpdateEtag(value: unknown): string {
    if (!validRowEtag(value)) {
        throw new OperatorError("ROW_ETAG_INVALID", "A non-wildcard row ETag is required for update.");
    }
    return value.trim();
}

function rowListTop(value: unknown): number {
    if (value === undefined) {
        return DEFAULT_TABLE_ROW_LIST_TOP;
    }
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_TABLE_ROW_LIST_TOP) {
        throw new OperatorError(
            "ROW_TOP_INVALID",
            `top must be an integer between 1 and ${MAX_TABLE_ROW_LIST_TOP}.`,
        );
    }
    return value;
}

function rowListSelect(value: unknown): string[] | undefined {
    if (value === undefined) {
        return undefined;
    }
    if (!Array.isArray(value) || value.length === 0) {
        throw new OperatorError("ROW_SELECT_INVALID", "select must be a non-empty array of valid Dataverse field identifiers.");
    }
    const selectedFields: string[] = [];
    for (const field of value) {
        if (typeof field !== "string" || !rowIdentifierPattern.test(field)) {
            throw new OperatorError("ROW_SELECT_INVALID", "select must be a non-empty array of valid Dataverse field identifiers.");
        }
        selectedFields.push(field);
    }
    return [...new Set(selectedFields)];
}

function isRowFilterScalar(value: unknown): value is string | number | boolean {
    return typeof value === "string" ||
        typeof value === "boolean" ||
        (typeof value === "number" && Number.isFinite(value));
}

function rowListFilters(value: unknown): TableRowListFilter[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new OperatorError("ROW_FILTER_INVALID", "filter must be an array of structured filter objects.");
    }
    return value.map((filter): TableRowListFilter => {
        if (!isRecord(filter) ||
            typeof filter.field !== "string" ||
            !rowIdentifierPattern.test(filter.field) ||
            (filter.op !== "eq" && filter.op !== "contains") ||
            !isRowFilterScalar(filter.value) ||
            (filter.op === "contains" && typeof filter.value !== "string")) {
            throw new OperatorError("ROW_FILTER_INVALID", "filter entries require a valid field, eq/contains operator, and scalar value.");
        }
        return {
            field: filter.field,
            op: filter.op,
            value: filter.value,
        };
    });
}

export async function listTableRows(
    input: TableRowListInput,
    tokenProvider?: TokenProvider,
): Promise<TableRowListResult> {
    const entitySet = requireRowEntitySet(input?.entitySet);
    const select = rowListSelect(input?.select);
    const filters = rowListFilters(input?.filter);
    const top = rowListTop(input?.top);
    const query: string[] = [];
    if (select) {
        query.push(`$select=${select.join(",")}`);
    }
    if (filters.length > 0) {
        const allowedFilterFields = new Set(filters.map((filter) => filter.field));
        const filter = buildFilter(filters, allowedFilterFields);
        query.push(`$filter=${encodeURIComponent(filter)}`);
    }
    query.push(`$top=${top}`);
    const rows = await allPagesWithProvider<MetadataRow>(`${entitySet}?${query.join("&")}`, top, tokenProvider);
    const limitedRows = rows.slice(0, top);
    return { rows: limitedRows, count: limitedRows.length };
}

export async function getTableRow(
    entitySetValue: unknown,
    idValue: unknown,
    tokenProvider?: TokenProvider,
): Promise<TableRowGetResult> {
    const entitySet = requireRowEntitySet(entitySetValue);
    const id = requireRowId(idValue);
    const result = await dvWithProvider<MetadataRow>(`${entitySet}(${id})`, undefined, tokenProvider);
    if (!isRecord(result.body)) {
        throw new OperatorError("ROW_NOT_FOUND", "Dataverse did not return a row representation.");
    }
    return { row: result.body, etag: responseRowEtag(result.body, result.etag) };
}

async function resolveRowPrimaryIdAttribute(entitySet: string, tokenProvider?: TokenProvider): Promise<string> {
    const query = `EntityDefinitions?$select=EntitySetName,LogicalName,PrimaryIdAttribute&$filter=${encodeURIComponent(`EntitySetName eq '${entitySet}'`)}`;
    const definitions = await allPagesWithProvider<MetadataRow>(query, undefined, tokenProvider);
    const definition = definitions.find((item) => item.EntitySetName === entitySet);
    if (!definition) {
        throw new OperatorError("ROW_ENTITY_SET_NOT_FOUND", `No Dataverse table metadata matched entity set '${entitySet}'.`);
    }
    const primaryIdAttribute = definition.PrimaryIdAttribute;
    if (typeof primaryIdAttribute !== "string" || !rowIdentifierPattern.test(primaryIdAttribute)) {
        throw new OperatorError("ROW_PRIMARY_ID_ATTRIBUTE_INVALID", "Dataverse table metadata did not contain a valid PrimaryIdAttribute.");
    }
    return primaryIdAttribute;
}

export async function createTableRow(
    entitySetValue: unknown,
    fieldsValue: unknown,
    tokenProvider?: TokenProvider,
): Promise<TableRowWriteResult> {
    const entitySet = requireRowEntitySet(entitySetValue);
    const rowValues = requireRowFields(fieldsValue);
    const primaryIdAttribute = await resolveRowPrimaryIdAttribute(entitySet, tokenProvider);
    const result: DvResult<MetadataRow> = await dispatchPossiblyAmbiguousWrite(
        "row create",
        () => dvWithProvider<MetadataRow>(entitySet, {
            method: "POST",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify(rowValues),
        }, tokenProvider),
    );
    if (!isRecord(result.body)) {
        throw new OperatorError(
            "ROW_CREATE_REPRESENTATION_MISSING",
            "The row create may have succeeded, but Dataverse returned no representation. Verify whether the row exists before retrying.",
        );
    }
    let id: string;
    try {
        id = requireRowId(result.body[primaryIdAttribute]);
    } catch {
        throw new OperatorError(
            "ROW_CREATE_ID_MISSING",
            `The row create may have succeeded, but Dataverse returned no valid '${primaryIdAttribute}' ID. Verify whether the row exists before retrying.`,
        );
    }
    return { id, etag: responseRowEtag(result.body, result.etag, "create") };
}

export async function updateTableRow(
    entitySetValue: unknown,
    idValue: unknown,
    fieldsValue: unknown,
    etagValue: unknown,
    tokenProvider?: TokenProvider,
): Promise<TableRowWriteResult> {
    const entitySet = requireRowEntitySet(entitySetValue);
    const id = requireRowId(idValue);
    const rowValues = requireRowFields(fieldsValue);
    const etag = requireUpdateEtag(etagValue);
    const result: DvResult<MetadataRow> = await dispatchPossiblyAmbiguousWrite(
        "row update",
        () => dvWithProvider<MetadataRow>(`${entitySet}(${id})`, {
            method: "PATCH",
            headers: { "If-Match": etag, Prefer: "return=representation" },
            body: JSON.stringify(rowValues),
        }, tokenProvider),
    );
    return { id, etag: responseRowEtag(result.body, result.etag, "update") };
}

export interface TableStringColumn {
    logicalName: string;
    displayName: string;
    type: "string";
    maxLength: number;
}

export interface TableCreateInput {
    solutionId: string;
    logicalName: string;
    displayName: string;
    pluralDisplayName: string;
    languageCode: number;
    primaryName: Omit<TableStringColumn, "type">;
    columns: TableStringColumn[];
}

export interface TableColumnAddInput {
    solutionId: string;
    logicalName: string;
    languageCode: number;
    column: TableStringColumn;
}

function invalid(message: string): never {
    throw new OperatorError("TABLE_SCHEMA_INPUT_INVALID", message);
}

function object(value: unknown, allowedFields: string[], name: string): asserts value is Record<string, unknown> {
    if (typeof value !== "object" || value === null || Array.isArray(value) ||
        Object.keys(value).some((key) => !allowedFields.includes(key))) {
        invalid(`${name} must be an object containing only supported fields.`);
    }
}

function customName(value: unknown, name: string): asserts value is string {
    if (typeof value !== "string" || value.length > 50 || !/^[a-z][a-z0-9]*_[a-z][a-z0-9_]*$/.test(value)) {
        invalid(`${name} must be a lowercase prefixed Dataverse name of at most 50 characters.`);
    }
}

function validateSchemaLabel(value: unknown, name: string): asserts value is string {
    if (typeof value !== "string" || value.trim() !== value || value.length < 1 || value.length > 200 ||
        [...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
        invalid(`${name} must be a non-empty label of at most 200 characters without control characters.`);
    }
}

function language(value: unknown): asserts value is number {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 65535) {
        invalid("languageCode must be a positive LCID.");
    }
}

function validateSchemaSolutionId(value: unknown): asserts value is string {
    if (typeof value !== "string" || !isGuid(value)) invalid("solutionId must be a GUID.");
}

function column(value: unknown, primary: boolean): void {
    object(value, primary ? ["logicalName", "displayName", "maxLength"] : ["logicalName", "displayName", "type", "maxLength"], primary ? "primaryName" : "column");
    customName(value.logicalName, "column logicalName");
    validateSchemaLabel(value.displayName, "column displayName");
    if (!primary && value.type !== "string") invalid("Only string columns are supported.");
    if (typeof value.maxLength !== "number" || !Number.isInteger(value.maxLength) || value.maxLength < 1 || value.maxLength > (primary ? 850 : 4000)) {
        invalid("column maxLength is outside the supported range.");
    }
}

function validateCreate(input: unknown): asserts input is TableCreateInput {
    object(input, ["solutionId", "logicalName", "displayName", "pluralDisplayName", "languageCode", "primaryName", "columns"], "input");
    validateSchemaSolutionId(input.solutionId);
    customName(input.logicalName, "logicalName");
    validateSchemaLabel(input.displayName, "displayName");
    validateSchemaLabel(input.pluralDisplayName, "pluralDisplayName");
    language(input.languageCode);
    column(input.primaryName, true);
    if (!Array.isArray(input.columns) || input.columns.length > 100) invalid("columns must be an array of at most 100 text columns.");
    for (const item of input.columns) column(item, false);
    const names = [input.primaryName, ...input.columns].map((item) => {
        object(item, ["logicalName", "displayName", "type", "maxLength"], "column");
        return item.logicalName;
    });
    if (new Set(names).size !== names.length) invalid("Column names must be distinct.");
}

function validateAdd(input: unknown): asserts input is TableColumnAddInput {
    object(input, ["solutionId", "logicalName", "languageCode", "column"], "input");
    validateSchemaSolutionId(input.solutionId);
    if (typeof input.logicalName !== "string" || input.logicalName.length > 50 || !/^[a-z][a-z0-9_]*$/.test(input.logicalName)) {
        invalid("logicalName must be a lowercase Dataverse table name.");
    }
    language(input.languageCode);
    column(input.column, false);
}

async function unmanagedSolution(id: string, tokenProvider?: TokenProvider): Promise<{ name: string; prefix: string }> {
    const solution = (await dvWithProvider<Record<string, unknown>>(
        `solutions(${guid(id)})?$select=uniquename,ismanaged&$expand=publisherid($select=customizationprefix)`,
        undefined,
        tokenProvider,
    )).body;
    const publisher = solution?.publisherid;
    const prefix = publisher && typeof publisher === "object" && "customizationprefix" in publisher
        ? publisher.customizationprefix
        : undefined;
    if (!solution || solution.ismanaged !== false || typeof solution.uniquename !== "string" ||
        !/^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(solution.uniquename) ||
        ["default", "active", "commondataservicesdefaultsolution"].includes(solution.uniquename.toLowerCase()) ||
        typeof prefix !== "string" || !/^[a-z][a-z0-9]*$/i.test(prefix)) {
        throw new OperatorError("TABLE_SCHEMA_SOLUTION_INVALID", "Select an unmanaged, non-default solution with a verifiable publisher prefix.");
    }
    return { name: solution.uniquename, prefix: prefix.toLowerCase() };
}

function requirePublisherPrefix(prefix: string, names: string[]): void {
    if (names.some(name => !name.startsWith(`${prefix}_`))) {
        throw new OperatorError("TABLE_SCHEMA_PUBLISHER_PREFIX_INVALID", "New table and column names must use the solution publisher's prefix.");
    }
}

function localized(text: string, languageCode: number) {
    return {
        "@odata.type": "Microsoft.Dynamics.CRM.Label",
        LocalizedLabels: [{ "@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", Label: text, LanguageCode: languageCode }],
    };
}

function stringAttribute(input: Omit<TableStringColumn, "type">, languageCode: number, primary: boolean) {
    return {
        "@odata.type": "Microsoft.Dynamics.CRM.StringAttributeMetadata",
        AttributeType: "String",
        AttributeTypeName: { Value: "StringType" },
        SchemaName: input.logicalName,
        DisplayName: localized(input.displayName, languageCode),
        RequiredLevel: { Value: "None", CanBeChanged: true, ManagedPropertyLogicalName: "canmodifyrequirementlevelsettings" },
        FormatName: { Value: "Text" },
        MaxLength: input.maxLength,
        ...(primary ? { IsPrimaryName: true } : {}),
    };
}

async function findTable(logicalName: string, tokenProvider?: TokenProvider): Promise<string> {
    const filter = buildFilter([{ field: "LogicalName", op: "eq", value: logicalName }], new Set(["LogicalName"]));
    const rows = await allPagesWithProvider<Record<string, unknown>>(
        `EntityDefinitions?$select=MetadataId,LogicalName&$filter=${encodeURIComponent(filter)}`,
        undefined,
        tokenProvider,
    );
    if (rows.length !== 1 || rows[0]?.LogicalName !== logicalName || typeof rows[0]?.MetadataId !== "string" || !isGuid(rows[0].MetadataId)) {
        throw new OperatorError("TABLE_SCHEMA_TABLE_NOT_FOUND", "Expected exactly one table with valid matching metadata.");
    }
    return guid(rows[0].MetadataId);
}

async function postMetadata(path: string, name: string, body: unknown, tokenProvider?: TokenProvider): Promise<void> {
    try {
        await dvWithProvider(path, {
            method: "POST",
            headers: { "MSCRM.SolutionUniqueName": name },
            body: JSON.stringify(body),
        }, tokenProvider);
    } catch (error: unknown) {
        if (error instanceof OperatorError && /^DATAVERSE_HTTP_4(?!08)\d\d$/.test(error.code)) throw error;
        throw new OperatorError("TABLE_SCHEMA_WRITE_UNVERIFIED", "The metadata write may have succeeded; inspect Dataverse before retrying.", {
            cause: error instanceof Error ? error.message : String(error),
        });
    }
}

export async function createTable(input: TableCreateInput, tokenProvider?: TokenProvider): Promise<{ metadataId: string }> {
    validateCreate(input);
    const solution = await unmanagedSolution(input.solutionId, tokenProvider);
    requirePublisherPrefix(solution.prefix, [input.logicalName, input.primaryName.logicalName, ...input.columns.map(item => item.logicalName)]);
    await postMetadata("EntityDefinitions", solution.name, {
        "@odata.type": "Microsoft.Dynamics.CRM.EntityMetadata",
        SchemaName: input.logicalName,
        DisplayName: localized(input.displayName, input.languageCode),
        DisplayCollectionName: localized(input.pluralDisplayName, input.languageCode),
        OwnershipType: "UserOwned",
        IsActivity: false,
        HasActivities: false,
        HasNotes: false,
        Attributes: [
            stringAttribute(input.primaryName, input.languageCode, true),
            ...input.columns.map((item) => stringAttribute(item, input.languageCode, false)),
        ],
    }, tokenProvider);
    try {
        return { metadataId: await findTable(input.logicalName, tokenProvider) };
    } catch {
        throw new OperatorError("TABLE_SCHEMA_CREATE_UNVERIFIED", "The table may have been created, but its metadata ID could not be verified; inspect Dataverse before retrying.");
    }
}

export async function addTableColumn(input: TableColumnAddInput, tokenProvider?: TokenProvider): Promise<{ ok: true }> {
    validateAdd(input);
    const solution = await unmanagedSolution(input.solutionId, tokenProvider);
    requirePublisherPrefix(solution.prefix, [input.column.logicalName]);
    const metadataId = await findTable(input.logicalName, tokenProvider);
    const filter = buildFilter([
        { field: "_solutionid_value", op: "eq", value: guid(input.solutionId) },
        { field: "componenttype", op: "eq", value: 1 },
        { field: "objectid", op: "eq", value: metadataId },
    ], new Set(["_solutionid_value", "componenttype", "objectid"]));
    const components = await allPagesWithProvider<Record<string, unknown>>(
        `solutioncomponents?$select=objectid&$filter=${encodeURIComponent(filter)}`,
        undefined,
        tokenProvider,
    );
    if (components.length !== 1 || typeof components[0]?.objectid !== "string" ||
        !isGuid(components[0].objectid) || guid(components[0].objectid) !== metadataId) {
        throw new OperatorError("TABLE_SCHEMA_NOT_IN_SOLUTION", "The table is not unambiguously a component of the selected solution.");
    }
    await postMetadata(
        `EntityDefinitions(${metadataId})/Attributes`,
        solution.name,
        stringAttribute(input.column, input.languageCode, false),
        tokenProvider,
    );
    return { ok: true };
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