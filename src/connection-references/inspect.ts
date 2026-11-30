import { config } from "../core/config.js";
import { OperatorError } from "../core/errors.js";
import { dv } from "../dataverse/client.js";
import type { ConnectionReferenceBinding, ConnectionReferenceInspection, ConnectionReferenceResource, } from "./model.js";
interface DataverseListResponse {
    value?: unknown[];
}
function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}
function asString(value: unknown): string | undefined {
    return typeof value === "string" && value.length > 0
        ? value
        : undefined;
}
function asNumber(value: unknown): number | undefined {
    return typeof value === "number" ? value : undefined;
}
function asBoolean(value: unknown): boolean | undefined {
    return typeof value === "boolean" ? value : undefined;
}
function escapeODataString(value: string): string {
    return value.replace(/'/g, "''");
}
function mapResource(row: Record<string, unknown>): ConnectionReferenceResource {
    const logicalName = asString(row.connectionreferencelogicalname);
    const id = asString(row.connectionreferenceid);
    if (!logicalName || !id) {
        throw new OperatorError("CONNECTION_REFERENCE_INVALID", "Dataverse returned a connection reference without its ID or logical name.");
    }
    return {
        id,
        logicalName,
        displayName: asString(row.connectionreferencedisplayname) ??
            asString(row.displayname),
        connectorId: asString(row.connectorid),
        connectionId: asString(row.connectionid),
        solutionId: asString(row.solutionid),
        isManaged: asBoolean(row.ismanaged),
        stateCode: asNumber(row.statecode),
        statusCode: asNumber(row.statuscode),
        promptingBehavior: asNumber(row.promptingbehavior),
        connectionParametersConfig: row.connectionparametersconfig,
        connectionParameterSetConfig: row.connectionparametersetconfig,
        etag: asString(row["@odata.etag"]),
    };
}
function createBinding(resource: ConnectionReferenceResource): ConnectionReferenceBinding {
    return {
        logicalName: resource.logicalName,
        connectorId: resource.connectorId,
        connectionId: resource.connectionId,
        solutionId: resource.solutionId,
        isManaged: resource.isManaged,
        promptingBehavior: resource.promptingBehavior,
        hasConnectionParametersConfig: resource.connectionParametersConfig !== null &&
            resource.connectionParametersConfig !== undefined,
        hasConnectionParameterSetConfig: resource.connectionParameterSetConfig !== null &&
            resource.connectionParameterSetConfig !== undefined,
    };
}
export async function inspectConnectionReference(logicalName: string): Promise<ConnectionReferenceInspection> {
    const filter = escapeODataString(logicalName);
    const path = "connectionreferences" +
        `?$filter=connectionreferencelogicalname eq '${filter}'`;
    const response = await dv<DataverseListResponse>(path);
    const rows = Array.isArray(response.body.value)
        ? response.body.value.filter(isRecord)
        : [];
    if (rows.length === 0) {
        throw new OperatorError("CONNECTION_REFERENCE_NOT_FOUND", `No Dataverse connection reference found for logical name '${logicalName}'.`);
    }
    if (rows.length !== 1) {
        throw new OperatorError("CONNECTION_REFERENCE_AMBIGUOUS", `Expected one Dataverse connection reference for '${logicalName}', found ${rows.length}.`);
    }
    const row = rows[0];
    const resource = mapResource(row);
    return {
        environment: config.baseUrl,
        logicalName,
        count: rows.length,
        resource,
        binding: createBinding(resource),
        availableAttributes: Object.keys(row).sort(),
    };
}