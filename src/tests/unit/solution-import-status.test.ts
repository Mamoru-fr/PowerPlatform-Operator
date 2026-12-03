import { beforeEach, describe, expect, it, vi } from "vitest";
import { OperatorError } from "../../lib/core/errors.js";
import { CommandRegistry } from "../../application/registry.js";
import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";

const dvMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/client.js", () => ({ dv: dvMock }));

import { solutionImportStatusCommand } from "../../application/controllers/solutions.js";

const id = "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b";
const provider = {
    async getToken(): Promise<never> { throw new Error("offline"); },
    clearMemoryCache(): void {},
};
const context: ApplicationContext = { auth: { tokenProvider: provider } };
const registry = new CommandRegistry();
registry.register(solutionImportStatusCommand);

function row(overrides: Record<string, unknown> = {}) {
    return {
        importjobid: id,
        progress: 50,
        createdon: "2026-12-03T11:00:00Z",
        startedon: "2026-12-03T11:01:00Z",
        completedon: null,
        data: "sensitive component details",
        ...overrides,
    };
}

async function run(input: unknown) {
    return runCommand("solution.import.status", input, { context, registry });
}

describe("solution.import.status read-only", () => {
    it("is available through the default registry", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        expect(getCommandRegistry().list().find(command => command.id === "solution.import.status")?.effect).toBe("READ");
    });

    beforeEach(() => {
        dvMock.mockReset().mockResolvedValue({ status: 200, etag: null, body: row() });
    });

    it("reads only selected columns with the delegated provider and reports no success", async () => {
        expect(solutionImportStatusCommand.effect).toBe("READ");
        const result = await run({ importJobId: id.toUpperCase() });
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.data).toEqual({
            importJobId: id,
            progress: 50,
            createdOn: "2026-12-03T11:00:00Z",
            startedOn: "2026-12-03T11:01:00Z",
            completedOn: null,
            completion: "not_reported",
            outcome: "unknown",
        });
        expect(dvMock).toHaveBeenCalledOnce();
        expect(dvMock).toHaveBeenCalledWith(
            `importjobs(${id})?$select=importjobid,progress,createdon,startedon,completedon`,
            {},
            { tokenProvider: provider },
        );
        expect(JSON.stringify(result)).not.toContain("sensitive");
    });

    it("reports completion without inferring success even at 100%", async () => {
        dvMock.mockResolvedValue({ body: row({ progress: 100, completedon: "2026-12-03T11:02:00Z" }) });
        const result = await run({ importJobId: id });
        expect(result.ok && result.data).toMatchObject({
            completion: "recorded", outcome: "unknown", progress: 100,
            completedOn: "2026-12-03T11:02:00Z",
        });
    });

    it("allows nullable documented fields without inferring completion", async () => {
        dvMock.mockResolvedValue({ body: row({ progress: null, createdon: null, startedon: null }) });
        const result = await run({ importJobId: id });
        expect(result.ok && result.data).toMatchObject({
            progress: null, createdOn: null, startedOn: null, completion: "not_reported", outcome: "unknown",
        });
    });

    it("treats omitted optional fields as not reported", async () => {
        dvMock.mockResolvedValue({ body: { importjobid: id } });
        const result = await run({ importJobId: id });
        expect(result.ok && result.data).toMatchObject({
            progress: null, createdOn: null, startedOn: null, completedOn: null,
            completion: "not_reported", outcome: "unknown",
        });
    });

    it.each([undefined, null, {}, { importJobId: "bad" }, { importJobId: "00000000-0000-0000-0000-000000000000" }])(
        "rejects invalid identifier %s before Dataverse", async (input) => {
            const result = await run(input);
            expect(result.ok).toBe(false);
            if (!result.ok) expect(result.code).toBe("IMPORT_JOB_ID_INVALID");
            expect(dvMock).not.toHaveBeenCalled();
        },
    );

    it.each([
        null,
        row({ importjobid: "00000000-0000-4000-8000-000000000007" }),
        row({ progress: -1 }),
        row({ progress: 101 }),
        row({ progress: "50" }),
        row({ completedon: "not a date sensitive" }),
        { progress: 20 },
    ])("rejects malformed or mismatched response without exposing content", async (body) => {
        dvMock.mockResolvedValue({ body });
        const result = await run({ importJobId: id });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.code).toBe("IMPORT_JOB_RESPONSE_INVALID");
        expect(JSON.stringify(result)).not.toContain("sensitive");
    });

    it.each([
        [new OperatorError("DATAVERSE_NOT_FOUND", "sensitive details"), "DATAVERSE_NOT_FOUND"],
        [new OperatorError("DATAVERSE_HTTP_403", "sensitive details"), "DATAVERSE_HTTP_403"],
        [new Error("sensitive details"), "IMPORT_JOB_READ_FAILED"],
    ])("reports explicit errors without raw remote details", async (error, code) => {
        dvMock.mockRejectedValue(error);
        const result = await run({ importJobId: id });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.code).toBe(code);
        expect(JSON.stringify(result)).not.toContain("sensitive");
    });
});
