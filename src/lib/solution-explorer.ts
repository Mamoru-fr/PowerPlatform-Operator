import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "./core/config.js";
import { allPages } from "./dataverse/paging.js";
import { dv } from "./dataverse/client.js";
import { buildComponentTypeRegistry, describeType, registry, type RegistryEntry } from "./registry.js";
import { guid } from "./dataverse/query.js";

/** Ligne Dataverse brute : le Web API renvoie du JSON libre. */
type DvRow = Record<string, unknown>;
function isRecord(value: unknown): value is DvRow {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
const chunks = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const componentTypeMetadataQuery = "EntityDefinitions?$select=ObjectTypeCode,LogicalName,EntitySetName,PrimaryIdAttribute,PrimaryNameAttribute,DisplayName,IsCustomEntity,OwnershipType";

export async function resolveComponentTypeMetadata(types: readonly number[]) {
    const componentTypes = new Map<number, RegistryEntry>(registry);
    if (!types.some(type => !componentTypes.has(type))) {
        return { componentTypes, entityDefinitions: [] as DvRow[] };
    }

    const [componentTypeSet, entityDefinitions] = await Promise.all([
        dv<DvRow>("GlobalOptionSetDefinitions(Name='componenttype')?$Select=Options"),
        allPages<DvRow>(componentTypeMetadataQuery),
    ]);
    const options = componentTypeSet.body.Options;
    if (!Array.isArray(options)) {
        throw new Error("Dataverse componenttype metadata did not include its Options.");
    }
    const validOptions = options.filter(isRecord);
    if (validOptions.length !== options.length) {
        throw new Error("Dataverse componenttype metadata contains an invalid option.");
    }
    return {
        componentTypes: buildComponentTypeRegistry(validOptions, entityDefinitions),
        entityDefinitions,
    };
}

export async function exploreSolution(solutionId: string) {
    solutionId = guid(solutionId);
    const solution = (await dv<DvRow>(`solutions(${solutionId})?$select=solutionid,uniquename,friendlyname,ismanaged,version,modifiedon`)).body;
    const components = await allPages<DvRow>(`solutioncomponents?$select=solutioncomponentid,_solutionid_value,objectid,componenttype&$filter=_solutionid_value eq ${solutionId}`);
    const { componentTypes } = await resolveComponentTypeMetadata(
        components.map(component => Number(component.componenttype)),
    );
    const grouped: Record<string, DvRow[]> = {};
    for (const c of components) {
        const type = Number(c.componenttype);
        const d = componentTypes.get(type) ?? describeType(type);
        (grouped[d.kind] ??= []).push({ ...c, componentLabel: d.label });
    }
    // Resolve names for the two high-value types already proven in this environment.
    for (const kind of ["workflow", "webResource"]) {
        const list = grouped[kind] ?? [];
        const d = list[0] ? describeType(Number(list[0].componenttype)) : undefined;
        if (!d?.entitySet || !d.idField)
            continue;
        const map = new Map<string, DvRow>();
        for (const part of chunks(list.map(x => x.objectid).filter(Boolean), 20)) {
            const filter = part.map(id => `${d.idField} eq ${id}`).join(" or ");
            const select = kind === "workflow" ? "workflowid,name,category,statecode,statuscode,modifiedon" : "webresourceid,name,displayname,webresourcetype,modifiedon";
            const rows = await allPages<DvRow>(`${d.entitySet}?$select=${select}&$filter=${encodeURIComponent(filter)}`);
            for (const row of rows)
                map.set(String(row[d.idField]), row);
        }
        grouped[kind] = list.map(x => ({ ...x, resolved: map.get(String(x.objectid)) ?? null }));
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const dir = resolve(config.outputDir, "executions", `${stamp}_solution-explore_${solutionId}`);
    await mkdir(dir, { recursive: true });
    const counts = Object.fromEntries(Object.entries(grouped).map(([k, v]) => [k, v.length]));
    const summary = { solution, componentCount: components.length, counts, unresolvedTypes: [...new Set((grouped.unknown ?? []).map(x => x.componenttype))] };
    await writeFile(resolve(dir, "summary.json"), JSON.stringify(summary, null, 2));
    await writeFile(resolve(dir, "components.json"), JSON.stringify(components, null, 2));
    for (const [kind, rows] of Object.entries(grouped))
        await writeFile(resolve(dir, `${kind}.json`), JSON.stringify(rows, null, 2));
    return { dir, summary };
}