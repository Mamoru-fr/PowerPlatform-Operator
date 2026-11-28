import { dv } from "../dataverse/client.js";
import type { FlowRecord } from "./model.js";
type FlowPage = {
    value: FlowRecord[];
    "@odata.nextLink"?: string;
};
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
    return dv<FlowRecord>(`workflows(${id})?$select=workflowid,name,statecode,statuscode,modifiedon,clientdata`);
}
export async function updateClientData(id: string, clientdata: string, etag: string) {
    return dv(`workflows(${id})`, { method: "PATCH", headers: { "If-Match": etag }, body: JSON.stringify({ clientdata }) });
}