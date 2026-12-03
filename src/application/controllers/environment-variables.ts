import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import {
    listEnvironmentVariables,
    resolveEnvironmentVariable,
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
    async execute(): Promise<EnvironmentVariableListOutput> {
        const variables = await listEnvironmentVariables();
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
    async execute(input): Promise<EnvironmentVariableResolveOutput> {
        if (typeof input?.schemaName !== "string" || input.schemaName.trim() === "") {
            throw new OperatorError("ENV_VAR_NAME_MISSING", "Field 'schemaName' is required.");
        }
        return resolveEnvironmentVariable(input.schemaName);
    },
};
