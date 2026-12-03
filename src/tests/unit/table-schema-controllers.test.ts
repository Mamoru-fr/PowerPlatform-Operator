import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApplicationContext } from "../../application/context.js";
import { CommandRegistry } from "../../application/registry.js";
import { runCommand } from "../../application/run.js";
import { tableCreateCommand, tableColumnAddCommand } from "../../application/controllers/tables.js";
import { OperatorError } from "../../lib/core/errors.js";

const dvMock = vi.hoisted(() => vi.fn());
const allPagesMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/client.js", () => ({ dv: (...args: unknown[]) => dvMock(...args) }));
vi.mock("../../lib/dataverse/paging.js", () => ({ allPages: (...args: unknown[]) => allPagesMock(...args) }));

const solutionId = "00000000-0000-4000-8000-000000000001";
const metadataId = "00000000-0000-4000-8000-000000000002";
const primaryName = { logicalName: "demo_name", displayName: "Name", maxLength: 100 };
const column = { logicalName: "demo_note", displayName: "Note", type: "string", maxLength: 100 };
const create = { solutionId, logicalName: "demo_record", displayName: "Record", pluralDisplayName: "Records", languageCode: 1033, primaryName, columns: [column] };
const add = { solutionId, logicalName: "demo_record", languageCode: 1033, column };
const registry = new CommandRegistry();
registry.register(tableCreateCommand);
registry.register(tableColumnAddCommand);
const context: ApplicationContext = {
    auth: { tokenProvider: { async getToken() { throw new Error("offline"); }, clearMemoryCache() {} } },
};
const confirmed = { context, registry, confirmedWrite: true, confirmedCritical: true };

describe("table schema commands (offline)", () => {
    beforeEach(() => {
        dvMock.mockReset();
        allPagesMock.mockReset();
        dvMock.mockImplementation(async (path: string, init?: RequestInit) => {
            if (init?.method === "POST") {
                return { status: 204, body: null, etag: null };
            }
            if (path.startsWith("solutions(")) return { body: { ismanaged: false, uniquename: "demo_solution", publisherid: { customizationprefix: "demo" } } };
            throw new Error(`Unexpected request: ${path}`);
        });
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("EntityDefinitions?")) return [{ MetadataId: metadataId, LogicalName: "demo_record" }];
            if (path.startsWith("solutioncomponents?")) return [{ objectid: metadataId }];
            throw new Error(`Unexpected query: ${path}`);
        });
    });

    it.each([["table.create", create], ["table.column.add", add]])(
        "%s requires both confirmations before any request", async (id, input) => {
            for (const flags of [{}, { confirmedWrite: true }]) {
                const result = await runCommand(id, input, { context, registry, ...flags });
                expect(result.ok).toBe(false);
                if (!result.ok) expect(result.code).toBe(flags.confirmedWrite ? "CRITICAL_CONFIRMATION_REQUIRED" : "WRITE_CONFIRMATION_REQUIRED");
            }
            expect(dvMock).not.toHaveBeenCalled();
            expect(allPagesMock).not.toHaveBeenCalled();
        },
    );

    it("creates a table and its columns in one request with explicit solution association", async () => {
        const result = await runCommand("table.create", create, confirmed);
        expect(result).toEqual({ ok: true, data: { metadataId } });
        const post = dvMock.mock.calls.find(([, init]) => init?.method === "POST");
        expect(post?.[0]).toBe("EntityDefinitions");
        expect(post?.[1].headers["MSCRM.SolutionUniqueName"]).toBe("demo_solution");
        const body = JSON.parse(String(post?.[1].body));
        expect(body).toMatchObject({
            SchemaName: "demo_record", OwnershipType: "UserOwned", IsActivity: false,
            HasActivities: false, HasNotes: false,
            Attributes: [
                { SchemaName: "demo_name", IsPrimaryName: true, "@odata.type": "Microsoft.Dynamics.CRM.StringAttributeMetadata" },
                { SchemaName: "demo_note", MaxLength: 100, "@odata.type": "Microsoft.Dynamics.CRM.StringAttributeMetadata" },
            ],
        });
        expect(body.DisplayName.LocalizedLabels).toEqual([{ "@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", Label: "Record", LanguageCode: 1033 }]);
        expect(dvMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    });

    it("adds a column only after verifying table membership in the selected solution", async () => {
        const result = await runCommand("table.column.add", add, confirmed);
        expect(result).toEqual({ ok: true, data: { ok: true } });
        const membership = allPagesMock.mock.calls.find(([path]) => String(path).startsWith("solutioncomponents?"));
        expect(decodeURIComponent(String(membership?.[0]))).toContain(`_solutionid_value eq ${solutionId} and componenttype eq 1 and objectid eq ${metadataId}`);
        const post = dvMock.mock.calls.find(([, init]) => init?.method === "POST");
        expect(post?.[0]).toBe(`EntityDefinitions(${metadataId})/Attributes`);
        expect(post?.[1].headers["MSCRM.SolutionUniqueName"]).toBe("demo_solution");
        expect(JSON.parse(String(post?.[1].body))).toMatchObject({ SchemaName: "demo_note", AttributeType: "String", FormatName: { Value: "Text" }, MaxLength: 100 });
    });

    it.each([
        ["table.create", { ...create, logicalName: "other_record" }],
        ["table.create", { ...create, primaryName: { ...primaryName, logicalName: "other_name" } }],
        ["table.create", { ...create, columns: [{ ...column, logicalName: "other_note" }] }],
        ["table.column.add", { ...add, column: { ...column, logicalName: "other_note" } }],
    ])("%s rejects names outside the solution publisher prefix before writing", async (id, input) => {
        const result = await runCommand(id, input, confirmed);
        expect(result).toMatchObject({ ok: false, code: "TABLE_SCHEMA_PUBLISHER_PREFIX_INVALID" });
        expect(dvMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    });

    it.each([["table.create", create], ["table.column.add", add]])(
        "%s refuses to write when the solution publisher prefix cannot be verified", async (id, input) => {
            dvMock.mockResolvedValueOnce({ body: { ismanaged: false, uniquename: "demo_solution" } });
            const result = await runCommand(id, input, confirmed);
            expect(result).toMatchObject({ ok: false, code: "TABLE_SCHEMA_SOLUTION_INVALID" });
            expect(dvMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
        },
    );

    it.each([["table.create", create], ["table.column.add", add]])(
        "%s rejects managed and unverifiable solutions", async (id, input) => {
            for (const body of [{ ismanaged: true, uniquename: "demo_solution" }, { uniquename: "demo_solution" }, { ismanaged: false, uniquename: "bad\r\nname" }, { ismanaged: false, uniquename: "Default" }]) {
                dvMock.mockResolvedValueOnce({ body });
                const result = await runCommand(id, input, confirmed);
                expect(result.ok).toBe(false);
                if (!result.ok) expect(result.code).toBe("TABLE_SCHEMA_SOLUTION_INVALID");
            }
            expect(dvMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
        },
    );

    it("refuses a column when table membership is absent or ambiguous", async () => {
        for (const memberships of [[], [{ objectid: metadataId }, { objectid: metadataId }], [{ objectid: solutionId }]]) {
            allPagesMock.mockImplementation(async (path: string) => path.startsWith("EntityDefinitions?") ? [{ MetadataId: metadataId, LogicalName: "demo_record" }] : memberships);
            const result = await runCommand("table.column.add", add, confirmed);
            expect(result.ok).toBe(false);
            if (!result.ok) expect(result.code).toBe("TABLE_SCHEMA_NOT_IN_SOLUTION");
        }
        expect(dvMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    });

    it.each([
        ["table.create", { ...create, logicalName: "account" }],
        ["table.create", { ...create, unknown: true }],
        ["table.create", { ...create, columns: [column, column] }],
        ["table.create", { ...create, primaryName: { ...primaryName, logicalName: column.logicalName } }],
        ["table.create", { ...create, solutionId: "not-a-guid" }],
        ["table.create", { ...create, columns: [{ ...column, unexpected: true }] }],
        ["table.column.add", { ...add, logicalName: "account')/Attributes" }],
        ["table.column.add", { ...add, column: { ...column, type: "lookup" } }],
        ["table.column.add", { ...add, column: { ...column, maxLength: 0 } }],
        ["table.column.add", { ...add, languageCode: -1 }],
    ])("%s rejects malformed or unsupported input before any request", async (id, input) => {
        const result = await runCommand(id, input, confirmed);
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.code).toBe("TABLE_SCHEMA_INPUT_INVALID");
        expect(dvMock).not.toHaveBeenCalled();
        expect(allPagesMock).not.toHaveBeenCalled();
    });

    it("warns when table creation succeeded but its identifier cannot be verified", async () => {
        allPagesMock.mockResolvedValueOnce([]);
        const result = await runCommand("table.create", create, confirmed);
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("TABLE_SCHEMA_CREATE_UNVERIFIED");
            expect(result.message).toMatch(/may have been created/i);
        }
        expect(dvMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    });

    it("refuses to write when membership lookup fails", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("EntityDefinitions?")) return [{ MetadataId: metadataId, LogicalName: "demo_record" }];
            throw new Error("membership unavailable");
        });
        const result = await runCommand("table.column.add", add, confirmed);
        expect(result.ok).toBe(false);
        expect(dvMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    });

    it.each([["table.create", create], ["table.column.add", add]])(
        "%s warns instead of retrying an ambiguous write failure", async (id, input) => {
            dvMock.mockImplementation(async (_path: string, init?: RequestInit) => {
                if (init?.method === "POST") throw new Error("connection lost");
                return { body: { ismanaged: false, uniquename: "demo_solution", publisherid: { customizationprefix: "demo" } } };
            });
            const result = await runCommand(id, input, confirmed);
            expect(result.ok).toBe(false);
            if (!result.ok) {
                expect(result.code).toBe("TABLE_SCHEMA_WRITE_UNVERIFIED");
                expect(result.message).toMatch(/may have succeeded/i);
            }
            expect(dvMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
        },
    );

    it("preserves explicit Dataverse rejection errors", async () => {
        dvMock.mockImplementation(async (_path: string, init?: RequestInit) => {
            if (init?.method === "POST") throw new OperatorError("DATAVERSE_HTTP_400", "invalid schema");
            return { body: { ismanaged: false, uniquename: "demo_solution", publisherid: { customizationprefix: "demo" } } };
        });
        const result = await runCommand("table.create", create, confirmed);
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.code).toBe("DATAVERSE_HTTP_400");
    });
});
