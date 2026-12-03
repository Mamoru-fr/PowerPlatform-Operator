import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import {
    listEnvironmentVariables,
    resolveEnvironmentVariable,
    setExistingEnvironmentVariableValue,
} from "../../lib/environment-variables/repository.js";
import type { EnvironmentVariableInfo } from "../../lib/environment-variables/repository.js";

export interface EnvironmentVariableListOutput {
    variables: EnvironmentVariableInfo[];
    count: number;
}

export const environmentVariableListCommand: ApplicationCommand<void, EnvironmentVariableListOutput> = {
    id: "environment-variable.list",
    description: "List Dataverse environment variable definitions and effective values.",
    effect: "READ",
    help: {
        input: "none — lists every environment variable definition with its default, current and effective value.",
        example: {},
    },
    async execute(_input, context): Promise<EnvironmentVariableListOutput> {
        const variables = await listEnvironmentVariables(context.auth.tokenProvider);
        return { variables, count: variables.length };
    },
};

export type EnvironmentVariableResolveOutput = EnvironmentVariableInfo;

export const environmentVariableResolveCommand: ApplicationCommand<{ schemaName: string }, EnvironmentVariableResolveOutput> = {
    id: "environment-variable.resolve",
    description: "Resolve one Dataverse environment variable by schema name.",
    effect: "READ",
    help: {
        input: "{ schemaName: string } — the schema name of the definition (case is ignored), e.g. demo_SiteUrl.",
        example: { schemaName: "demo_SiteUrl" },
    },
    async execute(input, context): Promise<EnvironmentVariableResolveOutput> {
        if (typeof input?.schemaName !== "string" || input.schemaName.trim() === "") {
            throw new OperatorError("ENV_VAR_NAME_MISSING", "Field 'schemaName' is required.");
        }
        return resolveEnvironmentVariable(input.schemaName, context.auth.tokenProvider);
    },
};

export const environmentVariableValueSetCommand: ApplicationCommand<unknown, { definitionId: string; valueId: string }> = {
    id: "environment-variable.value.set",
    description: "Conditionally update one identified existing Text value row; no effective-value guarantee.",
    effect: "WRITE",
    help: {
        input: "{ definitionId: GUID, valueId: GUID, etag: string, value: string } — Text only, maximum 2000 characters. Obtain IDs and valueEtag from environment-variable.list. No create or upsert. Type and uniqueness checks are non-atomic: another writer can change the definition or add a value before PATCH. This updates only the identified row, without guaranteeing effective value or immediate propagation. Secrets and other types are unsupported.",
    },
    async execute(input, context) {
        return setExistingEnvironmentVariableValue(input, context.auth.tokenProvider);
    },
};
