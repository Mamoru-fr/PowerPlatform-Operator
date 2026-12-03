import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import { listPowerPagesTree } from "../../lib/resources.js";

function requireSolutionId(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new OperatorError("SOLUTION_ID_MISSING", "Field 'solutionId' is required.");
    }
    return value;
}

export type PowerPagesTreeOutput = Awaited<ReturnType<typeof listPowerPagesTree>>;

export const powerPagesTreeCommand: ApplicationCommand<
    { solutionId: string },
    PowerPagesTreeOutput
> = {
    id: "powerpages.tree",
    description: "Read a solution's Power Pages sites and their page hierarchy.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — an id from solution.list.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<PowerPagesTreeOutput> {
        return listPowerPagesTree(requireSolutionId(input?.solutionId));
    },
};
