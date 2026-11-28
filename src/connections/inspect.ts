import { getFlow } from "../flows/repository.js";
import { parseFlow } from "../flows/model.js";
import { indexFlowSource } from "../power-automate/source-index.js";
import { getOpenApiConnectionInputs, isRecord, } from "../power-automate/guards.js";
import type { PowerAutomateHost } from "../power-automate/model.js";
import type { ConnectionInspectionResult, ConnectionReferenceInfo, } from "./model.js";
interface ConnectionUsage {
    apiIds: Set<string>;
    operationIds: Set<string>;
    count: number;
}
function asString(value: unknown): string {
    return typeof value === "string" ? value : "";
}
function cloneRecord(value: unknown): Record<string, unknown> {
    if (!isRecord(value))
        return {};
    return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}
function apiIdFromReference(value: unknown): string {
    if (!isRecord(value))
        return "";
    if (typeof value.apiId === "string")
        return value.apiId;
    if (typeof value.id === "string")
        return value.id;
    if (isRecord(value.api) && typeof value.api.id === "string") {
        return value.api.id;
    }
    return "";
}
function connectorFromSignature(referenceName: string, apiId: string): string {
    const signature = `${referenceName} ${apiId}`.toLowerCase();
    if (signature.includes("commondataserviceforapps") ||
        signature.includes("dataverse"))
        return "dataverse";
    if (signature.includes("sharepoint"))
        return "sharepoint";
    if (signature.includes("teams"))
        return "teams";
    if (signature.includes("office365") ||
        signature.includes("outlook"))
        return "outlook";
    return "microsoft";
}
function getHostReferenceName(host: PowerAutomateHost): string {
    return asString(host.connectionReferenceName ?? host.connectionName);
}
function collectConnectionUsage(clientdata: string): Map<string, ConnectionUsage> {
    const index = indexFlowSource(clientdata);
    const usageByReference = new Map<string, ConnectionUsage>();
    for (const sourceNode of index.map.values()) {
        const inputs = getOpenApiConnectionInputs(sourceNode.value);
        if (!inputs)
            continue;
        const referenceName = getHostReferenceName(inputs.host);
        if (!referenceName)
            continue;
        const usage = usageByReference.get(referenceName) ?? {
            apiIds: new Set<string>(),
            operationIds: new Set<string>(),
            count: 0,
        };
        const apiId = asString(inputs.host.apiId);
        const operationId = asString(inputs.host.operationId);
        if (apiId)
            usage.apiIds.add(apiId);
        if (operationId)
            usage.operationIds.add(operationId);
        usage.count += 1;
        usageByReference.set(referenceName, usage);
    }
    return usageByReference;
}
function mapReference(referenceName: string, value: unknown, usage: ConnectionUsage | undefined): ConnectionReferenceInfo {
    const rawReference = cloneRecord(value);
    const apiId = apiIdFromReference(rawReference) ||
        (usage ? [...usage.apiIds][0] ?? "" : "");
    return {
        referenceName,
        apiId,
        connector: connectorFromSignature(referenceName, apiId),
        source: asString(rawReference.source),
        usedBy: usage?.count ?? 0,
        operationIds: usage ? [...usage.operationIds].sort() : [],
        rawReference,
    };
}
export async function inspectFlowConnections(flowId: string): Promise<ConnectionInspectionResult> {
    const live = await getFlow(flowId);
    const parsed = parseFlow(live.body.clientdata);
    const raw = parsed.properties.connectionReferences ?? {};
    const usageByReference = collectConnectionUsage(live.body.clientdata);
    const names = new Set([
        ...Object.keys(raw),
        ...usageByReference.keys(),
    ]);
    const references = [...names]
        .map((name) => mapReference(name, raw[name], usageByReference.get(name)))
        .sort((a, b) => a.referenceName.localeCompare(b.referenceName));
    return {
        flowId: live.body.workflowid,
        flowName: live.body.name,
        references,
        dataverse: references.filter((item) => item.connector === "dataverse"),
    };
}