import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import {
    inspectSolution,
    listResource,
    listSolutionComponents,
    createSolution,
    addSolutionComponent,
    removeSolutionComponent,
    publishSolutionComponent,
    type SolutionComponentPublishResult,
    type SolutionCreateInput,
    type SolutionComponentAddInput,
    type SolutionComponentWriteInput,
    type SolutionComponentSummary,
} from "../../lib/resources.js";
import {
    exploreSolution,
    packSolution,
    unpackSolution,
    updateSolutionVersion,
    exportSolution,
    importSolution,
    getSolutionImportStatus,
    type SolutionPacInput,
    type SolutionVersionInput,
    type SolutionVersionResult,
    type SolutionExportInput,
    type SolutionExportOutput,
    type SolutionImportOutput,
    type SolutionImportStatusInput,
    type SolutionImportStatusOutput,
} from "../../lib/solution-explorer.js";
import { saveSolutionContext } from "../../lib/context.js";

export const solutionImportCommand: ApplicationCommand<unknown, SolutionImportOutput> = {
    id: "solution.import",
    description: "Start an asynchronous solution import from a local ZIP; acceptance is not completion.",
    effect: "CRITICAL",
    help: {
        input: "{ zipfile: string, importJobId: GUID } — use a fresh, saved GUID. Import may activate flows and overwrite shared unmanaged customizations even with PublishWorkflows and OverwriteUnmanagedCustomizations set to false. Inspect the import job before retrying an uncertain request. ZIP64 and archives exceeding validation limits are refused.",
    },
    async execute(input, context) {
        return importSolution(input, context.auth.tokenProvider);
    },
};

export const solutionImportStatusCommand: ApplicationCommand<SolutionImportStatusInput, SolutionImportStatusOutput> = {
    id: "solution.import.status",
    description: "Read import job progress and dates; completion does not prove success.",
    effect: "READ",
    help: {
        input: "{ importJobId: GUID } — explicit import job ID, not a solution ID. Microsoft labels the table internal-use-only; completion does not establish the outcome.",
        example: { importJobId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input, context) {
        return getSolutionImportStatus(input, context.auth.tokenProvider);
    },
};

export const solutionExportCommand: ApplicationCommand<SolutionExportInput, SolutionExportOutput> = {
    id: "solution.export",
    description: "Export a solution ZIP as a sensitive RECOVERY artifact without publishing changes.",
    effect: "CRITICAL",
    help: {
        input: "{ solutionName: string, managed: boolean, fileName: string } — fileName is a new ZIP basename under output/exports. The ZIP is sensitive and unencrypted; an unmanaged export includes only published customizations and is not a complete backup. ZIP64 and archives exceeding validation limits are rejected.",
        example: { solutionName: "Example_Solution", managed: false, fileName: "example.zip" },
    },
    async execute(input, context) {
        return exportSolution(input, context.auth.tokenProvider);
    },
};

export const solutionVersionCommand: ApplicationCommand<SolutionVersionInput, SolutionVersionResult> = {
    id: "solution.version",
    description: "Set a strictly higher version on an unmanaged solution using ETag concurrency control.",
    effect: "WRITE",
    help: {
        input: "{ solutionId: GUID, version: string } — version must be four canonical numeric parts and greater than the current version.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b", version: "1.0.0.1" },
    },
    async execute(input, context) {
        return updateSolutionVersion(input, context.auth.tokenProvider);
    },
};

export const solutionPackCommand: ApplicationCommand<SolutionPacInput, { ok: true }> = {
    id: "solution.pack",
    description: "Pack a local solution directory using PAC CLI.",
    effect: "CRITICAL",
    help: {
        input: "{ folder: string, zipfile: string } — the ZIP must not already exist. On POSIX, the ZIP is created with owner-only permissions; its contents may still be sensitive.",
        example: { folder: "./solution/src", zipfile: "./solution.zip" },
    },
    async execute(input) {
        return packSolution(input);
    },
};

export const solutionUnpackCommand: ApplicationCommand<SolutionPacInput, { ok: true }> = {
    id: "solution.unpack",
    description: "Unpack a local solution ZIP using PAC CLI.",
    effect: "CRITICAL",
    help: {
        input: "{ folder: string, zipfile: string } — the destination must be new or empty.",
        example: { folder: "./solution/src", zipfile: "./solution.zip" },
    },
    async execute(input) {
        return unpackSolution(input);
    },
};

export const solutionCreateCommand: ApplicationCommand<SolutionCreateInput, { solutionId: string }> = {
    id: "solution.create",
    description: "Create an unmanaged solution.",
    effect: "WRITE",
    help: {
        input: "{ uniquename: string, friendlyName: string, publisherId: GUID, version?: string }",
        example: { uniquename: "demo_solution", friendlyName: "Demo", publisherId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input, context) {
        return createSolution(input, context.auth.tokenProvider);
    },
};

export const solutionComponentAddCommand: ApplicationCommand<SolutionComponentAddInput, { solutioncomponentid: string }> = {
    id: "solution.component.add",
    description: "Add an existing component to an unmanaged solution.",
    effect: "WRITE",
    help: {
        input: "{ solutionId: GUID, componentType: number, objectId: GUID, addRequiredComponents?: boolean }",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b", componentType: 29, objectId: "f1b1b832-cc2e-42d2-8e33-05a6eabc1234" },
    },
    async execute(input, context) {
        return addSolutionComponent(input, context.auth.tokenProvider);
    },
};

export const solutionComponentRemoveCommand: ApplicationCommand<SolutionComponentWriteInput, { ok: true }> = {
    id: "solution.component.remove",
    description: "Remove a component from an unmanaged solution without deleting the object.",
    effect: "WRITE",
    help: {
        input: "{ solutionId: GUID, componentType: number, objectId: GUID }",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b", componentType: 29, objectId: "f1b1b832-cc2e-42d2-8e33-05a6eabc1234" },
    },
    async execute(input, context) {
        return removeSolutionComponent(input, context.auth.tokenProvider);
    },
};

export const solutionComponentPublishCommand: ApplicationCommand<unknown, SolutionComponentPublishResult> = {
    id: "solution.component.publish",
    description: "Publish one identified component, not a solution or the environment.",
    effect: "WRITE",
    help: {
        input: "{ kind: 'table' | 'optionset' | 'dashboard' | 'webresource', identifier: string, acknowledgeSharedUnmanagedLayer: true } — table and optionset use logical names; dashboard and webresource use GUIDs. Unmanaged layers are shared across solutions. Publishing a table also publishes associated attributes, ribbons and forms. Global ribbon and sitemap publication are not supported.",
    },
    async execute(input, context) {
        return publishSolutionComponent(input, context.auth.tokenProvider);
    },
};

function requireSolutionId(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new OperatorError("SOLUTION_ID_MISSING", "Field 'solutionId' is required.");
    }
    return value;
}

export interface SolutionListOutput {
    solutions: Array<Record<string, unknown>>;
    count: number;
}

export const solutionListCommand: ApplicationCommand<void, SolutionListOutput> = {
    id: "solution.list",
    description: "List solutions.",
    effect: "READ",
    help: {
        input: "none — lists every solution of the environment, newest modified first.",
        example: {},
    },
    async execute(): Promise<SolutionListOutput> {
        const solutions = await listResource("solution");
        return { solutions, count: solutions.length };
    },
};

export type SolutionInspectOutput = Awaited<ReturnType<typeof inspectSolution>>;

export const solutionInspectCommand: ApplicationCommand<{ solutionId: string }, SolutionInspectOutput> = {
    id: "solution.inspect",
    description: "Inspect a solution.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — an id from solution.list.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<SolutionInspectOutput> {
        const solutionId = requireSolutionId(input?.solutionId);
        return inspectSolution(solutionId);
    },
};

export type SolutionExploreOutput = Awaited<ReturnType<typeof exploreSolution>>;

export const solutionExploreCommand: ApplicationCommand<{ solutionId: string }, SolutionExploreOutput> = {
    id: "solution.explore",
    description: "Explore solution components.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — writes the per-type component files under the output directory and returns the summary.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<SolutionExploreOutput> {
        const solutionId = requireSolutionId(input?.solutionId);
        return exploreSolution(solutionId);
    },
};

export type SolutionContextOutput = Awaited<ReturnType<typeof saveSolutionContext>>;

export const solutionContextCommand: ApplicationCommand<{ solutionId: string }, SolutionContextOutput> = {
    id: "solution.context",
    description: "Build solution context.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — explores the solution and writes its context.json under the output directory.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<SolutionContextOutput> {
        const solutionId = requireSolutionId(input?.solutionId);
        return saveSolutionContext(solutionId);
    },
};

export interface SolutionComponentListInput {
    solutionId: string;
    componentType?: number;
    nameContains?: string;
}

export const solutionComponentListCommand: ApplicationCommand<
    SolutionComponentListInput,
    SolutionComponentSummary[]
> = {
    id: "solution.component.list",
    description: "List and resolve components in a solution.",
    effect: "READ",
    help: {
        input: "{ solutionId: string, componentType?: number, nameContains?: string } — optionally filter by Dataverse component type code or resolved name.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b", componentType: 1 },
    },
    async execute(input): Promise<SolutionComponentSummary[]> {
        const solutionId = requireSolutionId(input?.solutionId);
        if (input?.componentType !== undefined &&
            (!Number.isSafeInteger(input.componentType) || input.componentType < 0)) {
            throw new Error("componentType must be a non-negative integer.");
        }
        if (input?.nameContains !== undefined &&
            (typeof input.nameContains !== "string" || input.nameContains.length > 200)) {
            throw new Error("nameContains must be a string of at most 200 characters.");
        }
        return listSolutionComponents(solutionId, {
            ...(input?.componentType !== undefined ? { componentType: input.componentType } : {}),
            ...(input?.nameContains !== undefined ? { nameContains: input.nameContains } : {}),
        });
    },
};
