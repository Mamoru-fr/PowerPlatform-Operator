import { beforeEach, describe, expect, it, vi } from "vitest";

const listSolutionTablesMock = vi.hoisted(() => vi.fn());
const inspectTableMock = vi.hoisted(() => vi.fn());

vi.mock("../../lib/resources.js", () => ({
    listSolutionTables: (...args: unknown[]) => listSolutionTablesMock(...args),
    inspectTable: (...args: unknown[]) => inspectTableMock(...args),
}));

import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import type { CommandResult } from "../../application/result.js";
import type { SolutionTableSummary } from "../../lib/resources.js";
import type { TableInspectOutput } from "../../application/controllers/tables.js";
import type { AccessToken } from "@azure/identity";

const SOLUTION_ID = "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b";
const TABLE = {
    logicalName: "demo_request",
    displayName: "Request",
    isCustom: true,
    ownership: "UserOwned",
    metadataId: "f1b1b832-cc2e-42d2-8e33-05a6eabc1234",
} satisfies SolutionTableSummary;

const context: ApplicationContext = {
    auth: {
        tokenProvider: {
            async getToken(): Promise<AccessToken> {
                throw new Error("offline test — no token expected");
            },
            clearMemoryCache(): void {},
        },
    },
};

async function run<TOutput>(id: string, input: unknown): Promise<CommandResult<TOutput>> {
    return runCommand<unknown, TOutput>(id, input, { context });
}

describe("table.* READ controllers", () => {
    beforeEach(() => {
        listSolutionTablesMock.mockReset();
        inspectTableMock.mockReset();
        listSolutionTablesMock.mockResolvedValue([TABLE]);
        inspectTableMock.mockResolvedValue({
            table: { logicalName: "demo_request" },
            attributes: [],
            keys: [],
            manyToOneRelationships: [],
            oneToManyRelationships: [],
            optionSets: [],
        });
    });

    it("lists solution tables through the service", async () => {
        const result = await run<SolutionTableSummary[]>("table.list", { solutionId: SOLUTION_ID });

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data).toEqual([TABLE]);
        }
        expect(listSolutionTablesMock).toHaveBeenCalledWith(SOLUTION_ID);
    });

    it("rejects table.list without a solution id", async () => {
        const result = await run<SolutionTableSummary[]>("table.list", {});

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("SOLUTION_ID_MISSING");
        }
        expect(listSolutionTablesMock).not.toHaveBeenCalled();
    });

    it("inspects a table schema through the service", async () => {
        const result = await run<TableInspectOutput>("table.inspect", { logicalName: "demo_request" });

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.table.logicalName).toBe("demo_request");
        }
        expect(inspectTableMock).toHaveBeenCalledWith("demo_request");
    });

    it("rejects table.inspect without a logical name", async () => {
        const result = await run<TableInspectOutput>("table.inspect", {});

        expect(result.ok).toBe(false);
        expect(inspectTableMock).not.toHaveBeenCalled();
    });

    it("registers both table commands as real READ commands", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        const commands = getCommandRegistry().list();

        expect(commands.find((command) => command.id === "table.list")?.effect).toBe("READ");
        expect(commands.find((command) => command.id === "table.inspect")?.effect).toBe("READ");
    });
});
