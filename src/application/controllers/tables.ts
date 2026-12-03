import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import {
    addTableColumn,
    createTable,
    createTableRow,
    getTableRow,
    inspectTable,
    listTableRows,
    listSolutionTables,
    updateTableRow,
    type TableRowGetResult,
    type TableRowListInput,
    type TableRowListResult,
    type TableRowWriteResult,
    type SolutionTableSummary,
    type TableColumnAddInput,
    type TableCreateInput,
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

export const tableCreateCommand: ApplicationCommand<TableCreateInput, { metadataId: string }> = {
    id: "table.create",
    description: "Create a table in an unmanaged solution. Unmanaged layers are shared; no absolute isolation is promised.",
    effect: "CRITICAL",
    help: {
        input: "{ solutionId, logicalName, displayName, pluralDisplayName, languageCode, primaryName: { logicalName, displayName, maxLength }, columns: [{ logicalName, displayName, type: 'string', maxLength }] } — names must use the solution publisher's prefix; text columns only; no publication. Unmanaged layers are shared, not isolated.",
    },
    async execute(input, context) {
        return createTable(input, context.auth.tokenProvider);
    },
};

export const tableColumnAddCommand: ApplicationCommand<TableColumnAddInput, { ok: true }> = {
    id: "table.column.add",
    description: "Add a text column to a table in an unmanaged solution. The table and unmanaged layer can be shared.",
    effect: "CRITICAL",
    help: {
        input: "{ solutionId, logicalName, languageCode, column: { logicalName, displayName, type: 'string', maxLength } } — column name must use the solution publisher's prefix; table membership is checked before the write, not atomically. No publication or absolute isolation.",
    },
    async execute(input, context) {
        return addTableColumn(input, context.auth.tokenProvider);
    },
};

export const tableRowListCommand: ApplicationCommand<
    TableRowListInput,
    TableRowListResult
> = {
    id: "table.row.list",
    description: "List rows from a Dataverse table entity set.",
    effect: "READ",
    help: {
        input: "{ entitySet: string, select?: string[], filter?: { field, op: 'eq' | 'contains', value }[], top?: number } — top defaults to 100 and is capped at 500.",
        example: {
            entitySet: "accounts",
            select: ["accountid", "name"],
            filter: [{ field: "name", op: "contains", value: "Example" }],
            top: 50,
        },
    },
    async execute(input, context) {
        return listTableRows(input, context.auth.tokenProvider);
    },
};

export const tableRowGetCommand: ApplicationCommand<
    { entitySet: string; id: string },
    TableRowGetResult
> = {
    id: "table.row.get",
    description: "Get a Dataverse row and its ETag.",
    effect: "READ",
    help: {
        input: "{ entitySet: string, id: GUID } — returns the row and its ETag for conditional updates.",
        example: { entitySet: "accounts", id: "00000000-0000-4000-8000-000000000001" },
    },
    async execute(input, context) {
        return getTableRow(input?.entitySet, input?.id, context.auth.tokenProvider);
    },
};

export const tableRowCreateCommand: ApplicationCommand<
    { entitySet: string; fields: Record<string, unknown> },
    TableRowWriteResult
> = {
    id: "table.row.create",
    description: "Create a Dataverse row.",
    effect: "CRITICAL",
    help: {
        input: "{ entitySet: string, fields: object } — fields are Dataverse logical column names.",
        example: { entitySet: "accounts", fields: { name: "Example account" } },
    },
    async execute(input, context) {
        return createTableRow(input?.entitySet, input?.fields, context.auth.tokenProvider);
    },
};

export const tableRowUpdateCommand: ApplicationCommand<
    { entitySet: string; id: string; fields: Record<string, unknown>; etag: string },
    TableRowWriteResult
> = {
    id: "table.row.update",
    description: "Update a Dataverse row using optimistic concurrency.",
    effect: "CRITICAL",
    help: {
        input: "{ entitySet: string, id: GUID, fields: object, etag: string } — etag is required; updates are conditional.",
        example: { entitySet: "accounts", id: "00000000-0000-4000-8000-000000000001", fields: { name: "Updated account" }, etag: 'W/"row-1"' },
    },
    async execute(input, context) {
        return updateTableRow(input?.entitySet, input?.id, input?.fields, input?.etag, context.auth.tokenProvider);
    },
};
