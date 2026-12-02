import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import {
    inspectSolution,
    listResource,
    listSolutionComponents,
    type SolutionComponentSummary,
} from "../../lib/resources.js";
import { exploreSolution } from "../../lib/solution-explorer.js";
import { saveSolutionContext } from "../../lib/context.js";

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
