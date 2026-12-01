import { allPages } from "../dataverse/paging.js";
import { guid } from "../dataverse/query.js";
import { resolveResourceCandidate } from "../resolution/auto.js";

export interface EnvironmentConnectionReference {
    id: string;
    logicalName: string;
    displayName: string;
    connectorId: string;
    connectionId: string;
    solutionIds: string[];
}
interface RawReference {
    connectionreferenceid?: string;
    connectionreferencelogicalname?: string;
    connectionreferencedisplayname?: string;
    connectorid?: string;
    connectionid?: string;
}
interface SolutionComponent {
    objectid?: string;
}
function normalizeConnectorId(value: string): string {
    return value.trim().toLowerCase().replace(/\/$/, "");
}
export async function listEnvironmentConnectionReferences(solutionId?: string): Promise<EnvironmentConnectionReference[]> {
    let allowedIds: Set<string> | undefined;
    if (solutionId) {
        const normalizedSolutionId = guid(solutionId);
        const components = await allPages<SolutionComponent>(
            "solutioncomponents?$select=objectid" +
            `&$filter=_solutionid_value eq ${normalizedSolutionId} and componenttype eq 372`,
        );
        allowedIds = new Set(components.map((item) => item.objectid?.toLowerCase()).filter((value): value is string => Boolean(value)));
    }
    const rows = await allPages<RawReference>(
        "connectionreferences?$select=connectionreferenceid,connectionreferencelogicalname,connectionreferencedisplayname,connectorid,connectionid",
    );
    return rows
        .filter((row) => row.connectionreferenceid && (!allowedIds || allowedIds.has(row.connectionreferenceid.toLowerCase())))
        .map((row) => ({
            id: row.connectionreferenceid!,
            logicalName: row.connectionreferencelogicalname ?? "",
            displayName: row.connectionreferencedisplayname ?? "",
            connectorId: row.connectorid ?? "",
            connectionId: row.connectionid ?? "",
            solutionIds: solutionId ? [guid(solutionId)] : [],
        }))
        .sort((left, right) => left.logicalName.localeCompare(right.logicalName));
}
export async function resolveEnvironmentConnectionReference(input: {
    connectorId: string;
    solutionId?: string;
    logicalName?: string;
}): Promise<EnvironmentConnectionReference> {
    const refs = await listEnvironmentConnectionReferences(input.solutionId);
    const expectedConnector = normalizeConnectorId(input.connectorId);
    const matches = refs.filter((item) => normalizeConnectorId(item.connectorId) === expectedConnector);
    const selected = await resolveResourceCandidate({
        resourceName: "connection_reference",
        candidates: matches,
        requestedId: input.logicalName,
        id: (item) => item.logicalName,
        label: (item) => `${item.displayName || item.logicalName} [${item.logicalName}]`,
    });
    if (!selected.connectionId) {
        throw new Error(`CONNECTION_REFERENCE_INCOMPLETE: '${selected.logicalName}' has no connectionId.`);
    }
    return selected;
}
export function flowConnectionReferenceValue(reference: EnvironmentConnectionReference): Record<string, unknown> {
    return {
        connectionName: reference.connectionId,
        source: "Invoker",
        id: reference.connectorId,
        api: { id: reference.connectorId },
        connection: { id: reference.connectionId },
    };
}