import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import {
    listEnvironmentConnectionReferences,
    resolveEnvironmentConnectionReference,
} from "../../lib/connection-references/repository.js";
import type { EnvironmentConnectionReference } from "../../lib/connection-references/repository.js";

export interface ConnectionReferenceListInput {
    solutionId?: string;
}

export interface ConnectionReferenceListOutput {
    references: EnvironmentConnectionReference[];
    count: number;
}

export const connectionReferenceListCommand: ApplicationCommand<ConnectionReferenceListInput, ConnectionReferenceListOutput> = {
    id: "connection-reference.list",
    description: "List environment or solution connection references.",
    effect: "READ",
    help: {
        input: "{ solutionId?: string } — omit solutionId to list the whole environment; provide it to filter to one solution.",
        example: {},
    },
    async execute(input: ConnectionReferenceListInput): Promise<ConnectionReferenceListOutput> {
        const references = await listEnvironmentConnectionReferences(input?.solutionId);
        return { references, count: references.length };
    },
};

export interface ConnectionReferenceResolveInput {
    connectorId: string;
    solutionId?: string;
    logicalName?: string;
}

export const connectionReferenceResolveCommand: ApplicationCommand<ConnectionReferenceResolveInput, EnvironmentConnectionReference> = {
    id: "connection-reference.resolve",
    description: "Resolve one connection reference for a connector.",
    effect: "READ",
    help: {
        input: "{ connectorId: string, solutionId?: string, logicalName?: string } — connectorId is the connector URL; logicalName disambiguates when several references exist.",
        example: { connectorId: "https://unitedstates001.dynamics.com/commondataserviceforapps" },
    },
    async execute(input: ConnectionReferenceResolveInput): Promise<EnvironmentConnectionReference> {
        if (typeof input?.connectorId !== "string" || input.connectorId.trim() === "") {
            throw new OperatorError("CONNECTOR_ID_MISSING", "Field 'connectorId' is required.");
        }
        return resolveEnvironmentConnectionReference({
            connectorId: input.connectorId,
            solutionId: input.solutionId,
            logicalName: input.logicalName,
        });
    },
};
