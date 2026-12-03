import { allPages } from "../dataverse/paging.js";
import { OperatorError } from "../core/errors.js";
import { dv } from "../dataverse/client.js";
import { isGuid } from "../core/identifiers.js";
import type { TokenProvider } from "../auth/token-provider.js";

interface DefinitionRow {
    environmentvariabledefinitionid?: string;
    schemaname?: string;
    displayname?: string;
    defaultvalue?: string;
    type?: number;
}
interface ValueRow {
    environmentvariablevalueid?: string;
    _environmentvariabledefinitionid_value?: string;
    value?: string;
    createdon?: string;
    "@odata.etag"?: string;
}
export interface EnvironmentVariableInfo {
    definitionId: string;
    schemaName: string;
    displayName: string;
    type?: number;
    defaultValue: string;
    currentValue: string;
    effectiveValue: string;
    valueId?: string;
    valueEtag?: string;
}
export async function listEnvironmentVariables(tokenProvider?: TokenProvider): Promise<EnvironmentVariableInfo[]> {
    const options = tokenProvider ? { tokenProvider } : undefined;
    const [definitions, values] = await Promise.all([
        allPages<DefinitionRow>("environmentvariabledefinitions?$select=environmentvariabledefinitionid,schemaname,displayname,defaultvalue,type", undefined, options),
        allPages<ValueRow>("environmentvariablevalues?$select=environmentvariablevalueid,_environmentvariabledefinitionid_value,value,createdon", undefined, options),
    ]);
    const byDefinition = new Map<string, ValueRow[]>();
    for (const value of values) {
        const id = value._environmentvariabledefinitionid_value?.toLowerCase();
        if (!id) continue;
        const list = byDefinition.get(id) ?? [];
        list.push(value);
        byDefinition.set(id, list);
    }
    return definitions.map((definition) => {
        const id = definition.environmentvariabledefinitionid ?? "";
        const candidates = [...(byDefinition.get(id.toLowerCase()) ?? [])]
            .toSorted((a, b) => String(b.createdon ?? "").localeCompare(String(a.createdon ?? "")));
        const selected = candidates.find((item) => item.value !== undefined && item.value !== null);
        const currentValue = selected?.value ?? "";
        const defaultValue = definition.defaultvalue ?? "";
        return {
            definitionId: id,
            schemaName: definition.schemaname ?? "",
            displayName: definition.displayname ?? "",
            type: definition.type,
            defaultValue,
            currentValue,
            effectiveValue: currentValue || defaultValue,
            ...(selected?.environmentvariablevalueid ? { valueId: selected.environmentvariablevalueid } : {}),
            ...(selected?.environmentvariablevalueid && selected["@odata.etag"] ? { valueEtag: selected["@odata.etag"] } : {}),
        };
    }).toSorted((a, b) => a.schemaName.localeCompare(b.schemaName));
}
export async function resolveEnvironmentVariable(schemaName: string, tokenProvider?: TokenProvider): Promise<EnvironmentVariableInfo> {
    const match = (await listEnvironmentVariables(tokenProvider)).find((item) => item.schemaName.toLowerCase() === schemaName.toLowerCase());
    if (!match) throw new OperatorError("ENVIRONMENT_VARIABLE_NOT_FOUND", `No environment variable matches schema name '${schemaName}'.`);
    if (!match.effectiveValue) throw new OperatorError("ENVIRONMENT_VARIABLE_VALUE_MISSING", `'${schemaName}' has no current or default value.`);
    return match;
}

type ValueSetInput = { definitionId: string; valueId: string; etag: string; value: string };

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStrictEtag(value: unknown): value is string {
    return typeof value === "string" && value.length <= 512
        && /^(?:W\/)?"[\x21\x23-\x7e\x80-\xff]+"(?![\s\S])/.test(value);
}

function validId(value: unknown): value is string {
    return typeof value === "string" && value.length === 36 && isGuid(value);
}

function validateValueSetInput(input: unknown): ValueSetInput {
    if (!isRecord(input) || !validId(input.definitionId) || !validId(input.valueId)
        || !isStrictEtag(input.etag) || typeof input.value !== "string" || input.value.length > 2000) {
        throw new OperatorError("ENVIRONMENT_VARIABLE_SET_INPUT_INVALID", "Provide definitionId, valueId, a strict non-wildcard ETag and a text value of at most 2000 characters.");
    }
    return { definitionId: input.definitionId, valueId: input.valueId, etag: input.etag, value: input.value };
}

function sameId(actual: unknown, expected: string): boolean {
    return validId(actual) && actual.toLowerCase() === expected.toLowerCase();
}

function deterministicRejection(error: unknown): error is OperatorError {
    if (!(error instanceof OperatorError)) return false;
    if (error.code === "DATAVERSE_NOT_FOUND" || error.code === "DATAVERSE_ETAG_CONFLICT") return true;
    const match = /^DATAVERSE_HTTP_(4\d\d)$/.exec(error.code);
    return match !== null && match[1] !== "408";
}

// Type and uniqueness checks are observations, not atomic assertions. Another
// writer can change the definition or add a value between these checks and PATCH.
export async function setExistingEnvironmentVariableValue(
    rawInput: unknown,
    tokenProvider: TokenProvider,
): Promise<{ definitionId: string; valueId: string }> {
    const input = validateValueSetInput(rawInput);
    if (!tokenProvider || typeof tokenProvider.getToken !== "function") {
        throw new OperatorError("TOKEN_PROVIDER_REQUIRED", "A delegated token provider is required.");
    }
    const options = { tokenProvider };
    const metadata = await dv<unknown>(
        "EntityDefinitions(LogicalName='environmentvariablevalue')?$select=IsOptimisticConcurrencyEnabled",
        { method: "GET" },
        options,
    );
    if (!isRecord(metadata.body) || metadata.body.IsOptimisticConcurrencyEnabled !== true) {
        throw new OperatorError("ENVIRONMENT_VARIABLE_CONCURRENCY_UNAVAILABLE", "Optimistic concurrency must be enabled for environmentvariablevalue.");
    }
    const definition = await dv<unknown>(
        `environmentvariabledefinitions(${input.definitionId})?$select=environmentvariabledefinitionid,type`,
        { method: "GET" },
        options,
    );
    if (!isRecord(definition.body) || !sameId(definition.body.environmentvariabledefinitionid, input.definitionId)) {
        throw new OperatorError("ENVIRONMENT_VARIABLE_DEFINITION_MISMATCH", "The requested definition could not be verified.");
    }
    if (definition.body.type !== 100000000) {
        throw new OperatorError("ENVIRONMENT_VARIABLE_TYPE_UNSUPPORTED", "Only Text variables are supported; secrets and all other types are refused.");
    }
    const rows = await allPages<unknown>(
        `environmentvariablevalues?$select=environmentvariablevalueid,_environmentvariabledefinitionid_value&$filter=_environmentvariabledefinitionid_value eq ${input.definitionId}`,
        2,
        options,
    );
    if (rows.length !== 1 || !isRecord(rows[0])
        || !sameId(rows[0].environmentvariablevalueid, input.valueId)
        || !sameId(rows[0]["_environmentvariabledefinitionid_value"], input.definitionId)) {
        throw new OperatorError("ENVIRONMENT_VARIABLE_VALUE_AMBIGUOUS", "Expected exactly one observed value row belonging to the requested definition and matching valueId.");
    }
    if (!isStrictEtag(rows[0]["@odata.etag"]) || rows[0]["@odata.etag"] !== input.etag) {
        throw new OperatorError("DATAVERSE_ETAG_CONFLICT", "The observed value row ETag is missing or differs from the requested ETag.");
    }
    let status: number;
    try {
        const result = await dv(`environmentvariablevalues(${input.valueId})`, {
            method: "PATCH",
            headers: { "If-Match": input.etag },
            body: JSON.stringify({ value: input.value }),
        }, options);
        status = result.status;
    } catch (error: unknown) {
        if (deterministicRejection(error)) {
            throw new OperatorError(error.code, "Dataverse rejected the conditional value-row update.");
        }
        throw new OperatorError("WRITE_RESULT_UNCERTAIN", "The value-row update may have succeeded. Inspect the row before retrying.");
    }
    if (status !== 204) {
        throw new OperatorError("WRITE_RESULT_UNCERTAIN", "The value-row update returned an unexpected response. Inspect the row before retrying.");
    }
    return { definitionId: input.definitionId, valueId: input.valueId };
}