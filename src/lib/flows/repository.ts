import { dv } from "../dataverse/client.js";
import type { FlowRecord } from "./model.js";
type FlowPage = {
    value: FlowRecord[];
    "@odata.nextLink"?: string;
};
export type FlowMeta = Omit<FlowRecord, "clientdata">;
const fetchStats = { full: 0, meta: 0 };
/**
 * Fetch instrumentation — lets the workspace cache regression prove that a
 * cached flow never costs a clientdata download (etag-first design).
 */
export function getFetchStats(): { full: number; meta: number } {
    return { ...fetchStats };
}
export function resetFetchStats(): void {
    fetchStats.full = 0;
    fetchStats.meta = 0;
}
async function getPage(urlOrPath: string) {
    if (urlOrPath.startsWith("http")) {
        const marker = "/api/data/v9.2/";
        const i = urlOrPath.indexOf(marker);
        if (i < 0)
            throw new Error("Unexpected Dataverse nextLink.");
        return dv<FlowPage>(urlOrPath.slice(i + marker.length));
    }
    return dv<FlowPage>(urlOrPath);
}
export async function listFlows() {
    const result: FlowRecord[] = [];
    let next: string | undefined = "workflows?$select=workflowid,name,statecode,statuscode,modifiedon&$filter=category eq 5&$orderby=modifiedon desc&$count=true";
    while (next) {
        const page = await getPage(next);
        result.push(...(page.body.value ?? []));
        next = page.body["@odata.nextLink"];
    }
    return result;
}
export async function getFlow(id: string) {
    fetchStats.full += 1;
    return dv<FlowRecord>(`workflows(${id})?$select=workflowid,name,statecode,statuscode,modifiedon,clientdata`);
}
/**
 * Metadata-only fetch (no clientdata) — the etag-first cache check.
 * Costs a few hundred bytes instead of the whole flow definition.
 */
export async function getFlowMeta(id: string) {
    fetchStats.meta += 1;
    return dv<FlowMeta>(`workflows(${id})?$select=workflowid,name,statecode,statuscode,modifiedon`);
}
export async function updateClientData(id: string, clientdata: string, etag: string) {
    return dv(`workflows(${id})`, { method: "PATCH", headers: { "If-Match": etag }, body: JSON.stringify({ clientdata }) });
}

/**
 * Crée un flow cloud Power Automate en brouillon (category 5, statecode 0).
 * Le POST ne renvoie pas l'id (header OData-EntityId non exposé par dv) :
 * la vérification se fait par relecture via findFlowByName — le contrôleur
 * flow.create échoue en FLOW_CREATE_NOT_VERIFIED si elle ne trouve rien.
 */
export async function createFlow(name: string, clientdata: string) {
    return dv<null>("workflows", {
        method: "POST",
        body: JSON.stringify({
            name,
            category: 5,
            statecode: 0,
            statuscode: 1,
            type: 1,
            primaryentity: "none",
            clientdata,
        }),
    });
}

/** Relecture par nom exact (les apostrophes sont échappées OData). */
export async function findFlowByName(name: string) {
    const escaped = name.replace(/'/g, "''");
    const page = await getPage(
        `workflows?$select=workflowid,name,statecode,statuscode,modifiedon&$filter=category eq 5 and name eq '${escaped}'`,
    );
    return page.body.value[0] ?? null;
}

export interface ConnectionReferenceRow {
    connectionreferencelogicalname: string;
    connectorid: string;
    connectionid: string | null;
}

/**
 * Les références de connexion de solution de l'environnement (table
 * connectionreference) — ce sont elles qui branchent les flows à
 * l'ouverture (la leçon C1 : un flow créé sans référence arrive débranché).
 */
export async function listConnectionReferences(): Promise<ConnectionReferenceRow[]> {
    const page = await getPage(
        "connectionreferences?$select=connectionreferencelogicalname,connectorid,connectionid&$orderby=connectionreferencelogicalname",
    );
    return page.body.value as unknown as ConnectionReferenceRow[];
}
