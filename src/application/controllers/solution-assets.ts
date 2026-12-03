import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import {
    listSolutionBots,
    listSolutionOptionSets,
    listSolutionRoles,
    listSolutionViews,
    type SolutionBotSummary,
    type SolutionOptionSetSummary,
    type SolutionRoleSummary,
    type SolutionViewSummary,
} from "../../lib/resources.js";

function requireSolutionId(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new OperatorError("SOLUTION_ID_MISSING", "Field 'solutionId' is required.");
    }
    return value;
}

export const viewListCommand: ApplicationCommand<
    { solutionId: string },
    SolutionViewSummary[]
> = {
    id: "view.list",
    description: "List saved views included in a solution.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — an id from solution.list.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<SolutionViewSummary[]> {
        return listSolutionViews(requireSolutionId(input?.solutionId));
    },
};

export const optionSetListCommand: ApplicationCommand<
    { solutionId: string },
    SolutionOptionSetSummary[]
> = {
    id: "optionset.list",
    description: "List global option sets and their choices in a solution.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — an id from solution.list.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<SolutionOptionSetSummary[]> {
        return listSolutionOptionSets(requireSolutionId(input?.solutionId));
    },
};

export const roleListCommand: ApplicationCommand<
    { solutionId: string },
    SolutionRoleSummary[]
> = {
    id: "role.list",
    description: "List security roles and field security profiles in a solution.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — an id from solution.list.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<SolutionRoleSummary[]> {
        return listSolutionRoles(requireSolutionId(input?.solutionId));
    },
};

export const botListCommand: ApplicationCommand<
    { solutionId: string },
    SolutionBotSummary[]
> = {
    id: "bot.list",
    description: "List bots and their solution components.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — an id from solution.list.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<SolutionBotSummary[]> {
        return listSolutionBots(requireSolutionId(input?.solutionId));
    },
};
