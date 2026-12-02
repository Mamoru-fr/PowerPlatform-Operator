import { allPages } from "../dataverse/paging.js";
import { guid } from "../dataverse/query.js";
import { OperatorError } from "../core/errors.js";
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
function normalizeConnectorId(value: string): string {
    return value.trim().toLowerCase().replace(/\/$/, "");
}
/**
 * D6 — la résolution AUTO lève des Error au préfixe "CONNECTION_REFERENCE_…" ;
 * elles deviennent des OperatorError cataloguées pour que operator_run
 * réponde code + message + suggestion, jamais un UNEXPECTED_ERROR brut.
 */
function toCatalogedError(error: unknown): unknown {
    if (error instanceof Error) {
        const match = /^(CONNECTION_REFERENCE_[A-Z_]+):/.exec(error.message);
        if (match) {
            return new OperatorError(match[1], error.message);
        }
    }
    return error;
}
export async function listEnvironmentConnectionReferences(solutionId?: string): Promise<EnvironmentConnectionReference[]> {
    let normalizedSolutionId: string | undefined;
    if (solutionId) {
        try {
            normalizedSolutionId = guid(solutionId);
        } catch {
            throw new OperatorError("SOLUTION_ID_INVALID", `Field 'solutionId' is not a valid GUID: '${solutionId}'.`);
        }
    }
    /*
     * Leçon live AGL (§1.4.1) : les connection references y portent
     * componenttype 10156, pas 372 — le détour solutioncomponents renvoyait
     * de faux zéros. Le lookup _solutionid_value existe sur l'entité : le
     * filtrage par solution est une requête OData standard, côté serveur.
     */
    const filter = normalizedSolutionId ? `&$filter=_solutionid_value eq ${normalizedSolutionId}` : "";
    const rows = await allPages<RawReference>(
        "connectionreferences?$select=connectionreferenceid,connectionreferencelogicalname,connectionreferencedisplayname,connectorid,connectionid" + filter,
    );
    return rows
        .filter((row) => row.connectionreferenceid)
        .map((row) => ({
            id: row.connectionreferenceid!,
            logicalName: row.connectionreferencelogicalname ?? "",
            displayName: row.connectionreferencedisplayname ?? "",
            connectorId: row.connectorid ?? "",
            connectionId: row.connectionid ?? "",
            solutionIds: normalizedSolutionId ? [normalizedSolutionId] : [],
        }))
        .toSorted((left, right) => left.logicalName.localeCompare(right.logicalName));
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
    }).catch((error: unknown) => {
        throw toCatalogedError(error);
    });
    if (!selected.connectionId) {
        throw new OperatorError("CONNECTION_REFERENCE_INCOMPLETE", `'${selected.logicalName}' has no connectionId.`);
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