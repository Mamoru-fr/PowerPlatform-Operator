import { allPages } from "./dataverse/paging.js";
import { buildFilter, envFilters, guid, type Filter } from "./dataverse/query.js";
import { dv } from "./dataverse/client.js";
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