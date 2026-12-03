import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import {
    inspectSolutionWebresource,
    listSolutionWebresources,
    uploadWebresource,
    type SolutionWebresourceSummary,
    type WebresourceUploadInput,
} from "../../lib/resources.js";

function requireSolutionId(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new OperatorError("SOLUTION_ID_MISSING", "Field 'solutionId' is required.");
    }
    return value;
}

function requireWebResourceId(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new Error("Field 'webResourceId' is required.");
    }
    return value;
}

export type WebresourceInspectOutput = Awaited<ReturnType<typeof inspectSolutionWebresource>>;

export const webresourceListCommand: ApplicationCommand<
    { solutionId: string },
    SolutionWebresourceSummary[]
> = {
    id: "webresource.list",
    description: "List webresources included in a solution.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — an id from solution.list.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<SolutionWebresourceSummary[]> {
        return listSolutionWebresources(requireSolutionId(input?.solutionId));
    },
};

export const webresourceInspectCommand: ApplicationCommand<
    { webResourceId: string },
    WebresourceInspectOutput
> = {
    id: "webresource.inspect",
    description: "Inspect webresource metadata and its base64 content.",
    effect: "READ",
    help: {
        input: "{ webResourceId: string } — a webresource id from webresource.list.",
        example: { webResourceId: "a1b1b832-cc2e-42d2-8e33-05a6eabc1234" },
    },
    async execute(input): Promise<WebresourceInspectOutput> {
        return inspectSolutionWebresource(requireWebResourceId(input?.webResourceId));
    },
};

export const webresourceUploadCommand: ApplicationCommand<WebresourceUploadInput, { webResourceId: string; published: false }> = {
    id: "webresource.upload",
    description: "Create a new, unpublished webresource; never update or publish. Unmanaged layers are shared across solutions.",
    effect: "WRITE",
    help: {
        input: "{ webResourceId: GUID, solutionId: GUID, name: string, type: number, contentBase64: string, acknowledgeSharedUnmanagedLayer: true } — create only, max 4 MiB, no publication.",
    },
    async execute(input, context) {
        return uploadWebresource(input, context.auth.tokenProvider);
    },
};
