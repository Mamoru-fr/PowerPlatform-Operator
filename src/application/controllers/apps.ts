import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import {
    inspectSolutionApp,
    listSolutionApps,
    type SolutionAppInspection,
    type SolutionAppSummary,
} from "../../lib/resources.js";

type AppKind = "canvas" | "model-driven";

function requireSolutionId(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new OperatorError("SOLUTION_ID_MISSING", "Field 'solutionId' is required.");
    }
    return value;
}

function requireAppId(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new Error("Field 'appId' is required.");
    }
    return value;
}

function requireAppKind(value: unknown): AppKind {
    if (value !== "canvas" && value !== "model-driven") {
        throw new Error("Field 'kind' must be 'canvas' or 'model-driven'.");
    }
    return value;
}

export const appListCommand: ApplicationCommand<
    { solutionId: string },
    SolutionAppSummary[]
> = {
    id: "app.list",
    description: "List model-driven and canvas apps in a solution.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — an id from solution.list.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<SolutionAppSummary[]> {
        return listSolutionApps(requireSolutionId(input?.solutionId));
    },
};

export const appInspectCommand: ApplicationCommand<
    { appId: string; kind: AppKind },
    SolutionAppInspection
> = {
    id: "app.inspect",
    description: "Inspect a model-driven or canvas app.",
    effect: "READ",
    help: {
        input: "{ appId: string, kind: 'model-driven' | 'canvas' } — use the kind from app.list.",
        example: { appId: "c1b1b832-cc2e-42d2-8e33-05a6eabc1234", kind: "model-driven" },
    },
    async execute(input): Promise<SolutionAppInspection> {
        return inspectSolutionApp(requireAppId(input?.appId), requireAppKind(input?.kind));
    },
};
