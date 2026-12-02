import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import {
    inspectTable,
    listSolutionTables,
    type SolutionTableSummary,
} from "../../lib/resources.js";

function requireSolutionId(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new OperatorError("SOLUTION_ID_MISSING", "Field 'solutionId' is required.");
    }
    return value;
}

export type TableInspectOutput = Awaited<ReturnType<typeof inspectTable>>;

export const tableListCommand: ApplicationCommand<
    { solutionId: string },
    SolutionTableSummary[]
> = {
    id: "table.list",
    description: "List tables included in a solution, including standard tables.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — an id from solution.list.",
        example: { solutionId: "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b" },
    },
    async execute(input): Promise<SolutionTableSummary[]> {
        return listSolutionTables(requireSolutionId(input?.solutionId));
    },
};

export const tableInspectCommand: ApplicationCommand<
    { logicalName: string },
    TableInspectOutput
> = {
    id: "table.inspect",
    description: "Inspect table metadata, columns, keys, relationships, and choices.",
    effect: "READ",
    help: {
        input: "{ logicalName: string } — a Dataverse table logical name.",
        example: { logicalName: "account" },
    },
    async execute(input) {
        if (typeof input?.logicalName !== "string" || input.logicalName.trim() === "") {
            throw new Error("Field 'logicalName' is required.");
        }
        return inspectTable(input.logicalName);
    },
};
