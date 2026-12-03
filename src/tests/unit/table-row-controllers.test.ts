import { beforeEach, describe, expect, it, vi } from "vitest";

const allPagesMock = vi.hoisted(() => vi.fn());
const dvMock = vi.hoisted(() => vi.fn());

vi.mock("../../lib/dataverse/paging.js", () => ({
    allPages: (...args: unknown[]) => allPagesMock(...args),
}));
vi.mock("../../lib/dataverse/client.js", () => ({
    dv: (...args: unknown[]) => dvMock(...args),
}));

import { CommandRegistry } from "../../application/registry.js";
import { getCommandRegistry } from "../../application/default-registry.js";
import { runCommand } from "../../application/run.js";
import {
    tableRowCreateCommand,
    tableRowGetCommand,
    tableRowListCommand,
    tableRowUpdateCommand,
} from "../../application/controllers/tables.js";
import type { ApplicationContext } from "../../application/context.js";
import type { CommandResult } from "../../application/result.js";
import type { AccessToken } from "@azure/identity";
import { OperatorError } from "../../lib/core/errors.js";

const ROW_ID = "00000000-0000-4000-8000-000000000001";
const ETAG = 'W/"row-1"';
const NEXT_ETAG = 'W/"row-2"';
const ROW = {
    accountid: ROW_ID,
    name: "Example account",
    "@odata.etag": ETAG,
};
const rowRegistry = new CommandRegistry();
rowRegistry.register(tableRowListCommand);
rowRegistry.register(tableRowGetCommand);
rowRegistry.register(tableRowCreateCommand);
rowRegistry.register(tableRowUpdateCommand);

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

async function run<TOutput>(id: string, input: unknown, confirmations: {
    confirmedWrite?: boolean;
    confirmedCritical?: boolean;
} = {}): Promise<CommandResult<TOutput>> {
    return runCommand<unknown, TOutput>(id, input, { context, registry: rowRegistry, ...confirmations });
}

function expectNotMissingCommand<T>(result: CommandResult<T>): void {
    if (!result.ok) {
        expect(result.code).not.toBe("COMMAND_NOT_FOUND");
    }
}

describe("table.row.* Dataverse controllers (offline)", () => {
    beforeEach(() => {
        allPagesMock.mockReset();
        dvMock.mockReset();
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("EntityDefinitions?")) {
                return [{ EntitySetName: "demo_records", LogicalName: "demo_record", PrimaryIdAttribute: "demo_recordid" }];
            }
            return [ROW];
        });
        dvMock.mockImplementation(async (path: string, init: RequestInit = {}) => {
            if (init.method === "POST") {
                const primaryIdAttribute = path === "demo_records" ? "demo_recordid" : "accountid";
                return {
                    status: 201,
                    etag: null,
                    body: { [primaryIdAttribute]: ROW_ID, ...JSON.parse(String(init.body)), "@odata.etag": ETAG },
                };
            }
            if (init.method === "PATCH") {
                return {
                    status: 200,
                    etag: null,
                    body: { accountid: ROW_ID, name: "Updated account", "@odata.etag": NEXT_ETAG },
                };
            }
            return { status: 200, etag: null, body: ROW };
        });
    });

    it("lists rows from the requested entity set through mocked Dataverse paging", async () => {
        const result = await run<{ rows: unknown[]; count: number }>("table.row.list", { entitySet: "accounts" });

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.rows).toEqual([ROW]);
            expect(result.data.count).toBe(1);
        }
        expect(allPagesMock).toHaveBeenCalledTimes(1);
        expect(String(allPagesMock.mock.calls[0]?.[0])).toMatch(/^accounts\?/);
        expect(String(allPagesMock.mock.calls[0]?.[0])).toContain("$top=100");
        expect(allPagesMock.mock.calls[0]?.[1]).toBe(100);
        expect(dvMock).not.toHaveBeenCalled();
    });

    it("lists selected, filtered rows with structured OData and applies top across all returned pages", async () => {
        const secondRow = { ...ROW, accountid: "00000000-0000-4000-8000-000000000002" };
        const thirdRow = { ...ROW, accountid: "00000000-0000-4000-8000-000000000003" };
        allPagesMock.mockResolvedValueOnce([ROW, secondRow, thirdRow]);

        const result = await run<{ rows: unknown[]; count: number }>("table.row.list", {
            entitySet: "accounts",
            select: ["accountid", "name"],
            filter: [{ field: "name", op: "contains", value: "Example" }],
            top: 2,
        });

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.rows).toEqual([ROW, secondRow]);
            expect(result.data.count).toBe(2);
        }
        const query = String(allPagesMock.mock.calls[0]?.[0]);
        expect(query).toContain("$select=accountid,name");
        expect(query).toContain("$top=2");
        expect(allPagesMock.mock.calls[0]?.[1]).toBe(2);
        expect(decodeURIComponent(query)).toContain("contains(name,'Example')");
    });

    it("bounds actual pagination transport and follows nextLink only until top is met", async () => {
        const secondRow = { ...ROW, accountid: "00000000-0000-4000-8000-000000000002" };
        const thirdRow = { ...ROW, accountid: "00000000-0000-4000-8000-000000000003" };
        const paths: string[] = [];
        dvMock.mockReset();
        dvMock.mockImplementation(async (path: string) => {
            paths.push(path);
            if (path === "accounts?$top=2") {
                return {
                    status: 200,
                    etag: null,
                    body: {
                        value: [ROW],
                        "@odata.nextLink": "https://org.example/api/data/v9.2/accounts?$skiptoken=page2",
                    },
                };
            }
            if (path === "accounts?$skiptoken=page2") {
                return {
                    status: 200,
                    etag: null,
                    body: {
                        value: [secondRow, thirdRow],
                        "@odata.nextLink": "https://org.example/api/data/v9.2/accounts?$skiptoken=page3",
                    },
                };
            }
            throw new Error(`unexpected page request: ${path}`);
        });

        const { allPages } = await vi.importActual<typeof import("../../lib/dataverse/paging.js")>(
            "../../lib/dataverse/paging.js",
        );
        const rows = await allPages<typeof ROW>("accounts?$top=2", 2);

        expect(rows).toEqual([ROW, secondRow]);
        expect(paths).toEqual(["accounts?$top=2", "accounts?$skiptoken=page2"]);
    });

    it("bounds top and rejects values outside the supported range before requesting Dataverse", async () => {
        const rows = Array.from({ length: 501 }, (_, index) => ({
            ...ROW,
            accountid: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        }));
        allPagesMock.mockResolvedValueOnce(rows);
        const maximum = await run<{ rows: unknown[]; count: number }>("table.row.list", { entitySet: "accounts", top: 500 });
        expect(maximum.ok).toBe(true);
        if (maximum.ok) {
            expect(maximum.data.count).toBe(500);
        }

        allPagesMock.mockClear();
        for (const top of [0, 501, 1.5]) {
            const invalidTop = await run("table.row.list", { entitySet: "accounts", top });
            expect(invalidTop.ok).toBe(false);
        }
        expect(allPagesMock).not.toHaveBeenCalled();
    });

    it("escapes filter literals and rejects raw OData filters or injected select/filter identifiers", async () => {
        const escaped = await run("table.row.list", {
            entitySet: "accounts",
            filter: [{ field: "name", op: "eq", value: "Example' or 1 eq 1" }],
        });
        expect(escaped.ok).toBe(true);
        expect(decodeURIComponent(String(allPagesMock.mock.calls[0]?.[0]))).toContain("name eq 'Example'' or 1 eq 1'");

        allPagesMock.mockClear();
        const rawFilter = await run("table.row.list", { entitySet: "accounts", filter: "name eq 'x' or 1 eq 1" });
        expect(rawFilter.ok).toBe(false);
        expect(allPagesMock).not.toHaveBeenCalled();

        const injectedField = await run("table.row.list", {
            entitySet: "accounts",
            select: ["name;$filter=statecode eq 0"],
        });
        expect(injectedField.ok).toBe(false);
        expect(allPagesMock).not.toHaveBeenCalled();
    });

    it("gets one row and exposes its valid ETag for a later conditional update", async () => {
        const result = await run<{ row: typeof ROW; etag: string }>("table.row.get", {
            entitySet: "accounts",
            id: ROW_ID,
        });

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.row.accountid).toBe(ROW_ID);
            expect(result.data.etag).toBe(ETAG);
        }
        expect(dvMock).toHaveBeenCalledTimes(1);
        expect(String(dvMock.mock.calls[0]?.[0])).toBe(`accounts(${ROW_ID})`);
        expect(allPagesMock).not.toHaveBeenCalled();
    });

    it.each([
        ["neither confirmation", {}, "WRITE_CONFIRMATION_REQUIRED"],
        ["write confirmation only", { confirmedWrite: true }, "CRITICAL_CONFIRMATION_REQUIRED"],
        ["critical confirmation only", { confirmedCritical: true }, "WRITE_CONFIRMATION_REQUIRED"],
    ])("refuses create without %s before any Dataverse request", async (_label, confirmations, code) => {
        const result = await run("table.row.create", { entitySet: "accounts", fields: { name: "New account" } }, confirmations);

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe(code);
        }
        expect(dvMock).not.toHaveBeenCalled();
        expect(allPagesMock).not.toHaveBeenCalled();
    });

    it("creates a row with both confirmations and sends only the supplied fields", async () => {
        const fields = { name: "New account" };
        const result = await run<{ id: string; etag: string }>("table.row.create", { entitySet: "demo_records", fields }, {
            confirmedWrite: true,
            confirmedCritical: true,
        });

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.id).toBe(ROW_ID);
            expect(result.data.etag).toBe(ETAG);
        }
        expect(dvMock).toHaveBeenCalledTimes(1);
        const [path, init] = dvMock.mock.calls[0] as [string, RequestInit];
        expect(path).toBe("demo_records");
        expect(init.method).toBe("POST");
        expect(new Headers(init.headers).get("Prefer")).toBe("return=representation");
        expect(JSON.parse(String(init.body))).toEqual(fields);
        const [metadataQuery] = allPagesMock.mock.calls[0] as [string];
        expect(metadataQuery).toContain("EntitySetName");
        expect(decodeURIComponent(metadataQuery)).toContain("EntitySetName eq 'demo_records'");
    });

    it("does not report create success when Dataverse omits the primary row ID", async () => {
        dvMock.mockResolvedValueOnce({ status: 201, etag: null, body: { "@odata.etag": ETAG } });
        const result = await run("table.row.create", {
            entitySet: "demo_records",
            fields: { name: "Missing ID" },
        }, { confirmedWrite: true, confirmedCritical: true });

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.message).toMatch(/may have succeeded.*before retry/i);
        }
    });

    it("warns against retrying a create when its representation has no ETag", async () => {
        dvMock.mockResolvedValueOnce({
            status: 201,
            etag: null,
            body: { demo_recordid: ROW_ID },
        });
        const result = await run("table.row.create", {
            entitySet: "demo_records",
            fields: { name: "Missing ETag" },
        }, { confirmedWrite: true, confirmedCritical: true });

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.message).toMatch(/may have succeeded.*before retry/i);
        }
    });

    it.each([
        ["neither confirmation", {}, "WRITE_CONFIRMATION_REQUIRED"],
        ["write confirmation only", { confirmedWrite: true }, "CRITICAL_CONFIRMATION_REQUIRED"],
        ["critical confirmation only", { confirmedCritical: true }, "WRITE_CONFIRMATION_REQUIRED"],
    ])("refuses update without %s before any Dataverse request", async (_label, confirmations, code) => {
        const result = await run("table.row.update", {
            entitySet: "accounts",
            id: ROW_ID,
            fields: { name: "Updated account" },
            etag: ETAG,
        }, confirmations);

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe(code);
        }
        expect(dvMock).not.toHaveBeenCalled();
        expect(allPagesMock).not.toHaveBeenCalled();
    });

    it.each([
        ["missing", undefined],
        ["blank", "   "],
        ["wildcard", "*"],
    ])("rejects an update with a %s ETag rather than sending an unconditional write", async (_label, etag) => {
        const result = await run("table.row.update", {
            entitySet: "accounts",
            id: ROW_ID,
            fields: { name: "Updated account" },
            ...(etag === undefined ? {} : { etag }),
        }, { confirmedWrite: true, confirmedCritical: true });

        expect(result.ok).toBe(false);
        expectNotMissingCommand(result);
        expect(dvMock).not.toHaveBeenCalled();
        expect(allPagesMock).not.toHaveBeenCalled();
    });

    it("updates a row conditionally and returns the new ETag", async () => {
        const result = await run<{ etag: string }>("table.row.update", {
            entitySet: "accounts",
            id: ROW_ID,
            fields: { name: "Updated account" },
            etag: ETAG,
        }, { confirmedWrite: true, confirmedCritical: true });

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.etag).toBe(NEXT_ETAG);
        }
        expect(dvMock).toHaveBeenCalledTimes(1);
        const [path, init] = dvMock.mock.calls[0] as [string, RequestInit];
        expect(path).toBe(`accounts(${ROW_ID})`);
        expect(init.method).toBe("PATCH");
        expect(new Headers(init.headers).get("If-Match")).toBe(ETAG);
        expect(new Headers(init.headers).get("Prefer")).toBe("return=representation");
        expect(JSON.parse(String(init.body))).toEqual({ name: "Updated account" });
    });

    it("uses the response ETag header when the update representation has no body ETag", async () => {
        dvMock.mockResolvedValueOnce({ status: 200, etag: NEXT_ETAG, body: { accountid: ROW_ID } });
        const result = await run<{ etag: string }>("table.row.update", {
            entitySet: "accounts",
            id: ROW_ID,
            fields: { name: "Updated account" },
            etag: ETAG,
        }, { confirmedWrite: true, confirmedCritical: true });

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.etag).toBe(NEXT_ETAG);
        }
    });

    it("warns against retrying an update when Dataverse returns no ETag", async () => {
        dvMock.mockResolvedValueOnce({ status: 200, etag: null, body: { accountid: ROW_ID } });
        const result = await run("table.row.update", {
            entitySet: "accounts",
            id: ROW_ID,
            fields: { name: "Updated account" },
            etag: ETAG,
        }, { confirmedWrite: true, confirmedCritical: true });

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.message).toMatch(/may have succeeded.*before retry/i);
        }
    });

    it.each([
        ["network", new TypeError("fetch failed")],
        ["timeout", new OperatorError("DATAVERSE_HTTP_408", "request timed out")],
        ["server", new OperatorError("DATAVERSE_HTTP_503", "service unavailable")],
        ["invalid JSON", new SyntaxError("invalid JSON")],
    ])("reports row.create post-dispatch %s failures as uncertain", async (_label, error) => {
        dvMock.mockRejectedValueOnce(error);
        const result = await run("table.row.create", {
            entitySet: "demo_records",
            fields: { name: "Example" },
        }, { confirmedWrite: true, confirmedCritical: true });

        expect(result).toMatchObject({
            ok: false,
            code: "WRITE_RESULT_UNCERTAIN",
            message: expect.stringMatching(/may have succeeded.*verify.*before retrying/i),
        });
    });

    it.each([
        ["network", new TypeError("fetch failed")],
        ["timeout", new OperatorError("DATAVERSE_HTTP_408", "request timed out")],
        ["server", new OperatorError("DATAVERSE_HTTP_503", "service unavailable")],
        ["invalid JSON", new SyntaxError("invalid JSON")],
    ])("reports row.update post-dispatch %s failures as uncertain", async (_label, error) => {
        dvMock.mockRejectedValueOnce(error);
        const result = await run("table.row.update", {
            entitySet: "accounts",
            id: ROW_ID,
            fields: { name: "Updated" },
            etag: ETAG,
        }, { confirmedWrite: true, confirmedCritical: true });

        expect(result).toMatchObject({
            ok: false,
            code: "WRITE_RESULT_UNCERTAIN",
            message: expect.stringMatching(/may have succeeded.*verify.*before retrying/i),
        });
    });

    it.each([
        ["row.create", "DATAVERSE_HTTP_400"],
        ["row.create", "DATAVERSE_HTTP_429"],
        ["row.update", "DATAVERSE_NOT_FOUND"],
        ["row.update", "DATAVERSE_ETAG_CONFLICT"],
    ])("preserves deterministic row write rejection %s/%s", async (command, code) => {
        dvMock.mockRejectedValueOnce(new OperatorError(code, "deterministic rejection"));
        const input = command === "row.create"
            ? { entitySet: "demo_records", fields: { name: "Example" } }
            : { entitySet: "accounts", id: ROW_ID, fields: { name: "Updated" }, etag: ETAG };
        const result = await run(command === "row.create" ? "table.row.create" : "table.row.update", input, {
            confirmedWrite: true,
            confirmedCritical: true,
        });

        expect(result).toMatchObject({ ok: false, code });
        expect(result.ok ? "" : result.message).not.toMatch(/may have succeeded/i);
    });

    it.each([
        ["entity-set path injection", "table.row.list", { entitySet: "accounts?$filter=name eq 'x'" }],
        ["invalid entity set", "table.row.list", { entitySet: "accounts/contacts" }],
        ["entity-set identifier injection", "table.row.list", { entitySet: "accounts;drop" }],
        ["malformed row GUID", "table.row.get", { entitySet: "accounts", id: "not-a-guid" }],
        ["row GUID path injection", "table.row.get", { entitySet: "accounts", id: `${ROW_ID}/contacts` }],
        ["invalid field identifier", "table.row.update", {
            entitySet: "accounts",
            id: ROW_ID,
            fields: { "invalid field": "injected" },
            etag: ETAG,
        }],
        ["field-identifier OData injection", "table.row.update", {
            entitySet: "accounts",
            id: ROW_ID,
            fields: { "name);$filter=statecode eq 0": "injected" },
            etag: ETAG,
        }],
    ])("rejects %s before making a Dataverse request", async (_label, command, input) => {
        const isWrite = command === "table.row.update";
        const result = await run(command, input, isWrite
            ? { confirmedWrite: true, confirmedCritical: true }
            : {});

        expect(result.ok).toBe(false);
        expectNotMissingCommand(result);
        expect(dvMock).not.toHaveBeenCalled();
        expect(allPagesMock).not.toHaveBeenCalled();
    });

    it("registers list/get/create/update with the required effects and keeps delete unregistered", () => {
        const commands = rowRegistry.list();

        for (const id of ["table.row.list", "table.row.get"]) {
            expect(commands.find((command) => command.id === id)?.effect).toBe("READ");
        }
        for (const id of ["table.row.create", "table.row.update"]) {
            expect(commands.find((command) => command.id === id)?.effect).toBe("CRITICAL");
        }
        expect(commands.some((command) => command.id === "table.row.delete")).toBe(false);
    });

    it("registers the four row commands in the real application registry", () => {
        const commands = getCommandRegistry().list();

        expect(commands.find((command) => command.id === "table.row.list")?.effect).toBe("READ");
        expect(commands.find((command) => command.id === "table.row.get")?.effect).toBe("READ");
        expect(commands.find((command) => command.id === "table.row.create")?.effect).toBe("CRITICAL");
        expect(commands.find((command) => command.id === "table.row.update")?.effect).toBe("CRITICAL");
        expect(commands.some((command) => command.id === "table.row.delete")).toBe(false);
    });
});
