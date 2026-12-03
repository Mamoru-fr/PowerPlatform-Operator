import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApplicationContext } from "../../application/context.js";
import { runCommand } from "../../application/run.js";
import type { TokenProvider } from "../../lib/auth/token-provider.js";

const dvMock = vi.hoisted(() => vi.fn());
const allPagesMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/client.js", () => ({
    dv: (...args: unknown[]) => dvMock(...args),
}));
vi.mock("../../lib/dataverse/paging.js", () => ({
    allPages: (...args: unknown[]) => allPagesMock(...args),
}));

const SOLUTION_ID = "00000000-0000-4000-8000-000000000001";
const COMPONENT_ID = "00000000-0000-4000-8000-000000000002";
const TABLE_ID = "00000000-0000-4000-8000-000000000003";
const ROW_ID = "00000000-0000-4000-8000-000000000004";
const ROW_ETAG = 'W/"row-1"';
const SOLUTION_ETAG = 'W/"solution-1"';
const provider: TokenProvider = {
    async getToken() {
        return { token: "offline", expiresOnTimestamp: Number.MAX_SAFE_INTEGER };
    },
    clearMemoryCache() {},
};
const context: ApplicationContext = { auth: { tokenProvider: provider } };

function expectEveryRequestToUseProvider(): void {
    expect(dvMock.mock.calls.length + allPagesMock.mock.calls.length).toBeGreaterThan(0);
    for (const call of dvMock.mock.calls as unknown[][]) {
        expect((call[2] as { tokenProvider?: TokenProvider } | undefined)?.tokenProvider).toBe(provider);
    }
    for (const call of allPagesMock.mock.calls as unknown[][]) {
        expect((call[2] as { tokenProvider?: TokenProvider } | undefined)?.tokenProvider).toBe(provider);
    }
}

describe("delegated token provider propagation for new commands (offline)", () => {
    beforeEach(() => {
        dvMock.mockReset();
        allPagesMock.mockReset();
        dvMock.mockImplementation(async (path: string, init: RequestInit = {}) => {
            if (path.startsWith("solutions(")) {
                return {
                    status: 200,
                    etag: SOLUTION_ETAG,
                    body: {
                        solutionid: SOLUTION_ID,
                        uniquename: "demo_solution",
                        ismanaged: false,
                        version: "1.2.3.4",
                        publisherid: { customizationprefix: "demo" },
                    },
                };
            }
            if (path.startsWith("accounts(") && init.method === "PATCH") {
                return { status: 200, etag: null, body: { accountid: ROW_ID, "@odata.etag": ROW_ETAG } };
            }
            if (path.startsWith("accounts(")) {
                return { status: 200, etag: null, body: { accountid: ROW_ID, "@odata.etag": ROW_ETAG } };
            }
            if (init.method === "POST" && path === "solutions?$select=solutionid") {
                return { status: 201, etag: null, body: { solutionid: SOLUTION_ID } };
            }
            if (init.method === "POST" && path === "AddSolutionComponent") {
                return { status: 200, etag: null, body: { id: COMPONENT_ID } };
            }
            if (init.method === "POST" && path === "accounts") {
                return { status: 201, etag: null, body: { accountid: ROW_ID, "@odata.etag": ROW_ETAG } };
            }
            if (init.method === "PATCH" && path === `solutions(${SOLUTION_ID})`) {
                return { status: 200, etag: SOLUTION_ETAG, body: {} };
            }
            return { status: 204, etag: null, body: null };
        });
        let removalReads = 0;
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("EntityDefinitions?") && path.includes("EntitySetName")) {
                return [{ EntitySetName: "accounts", LogicalName: "account", PrimaryIdAttribute: "accountid" }];
            }
            if (path.startsWith("EntityDefinitions?")) {
                return [{ MetadataId: TABLE_ID, LogicalName: "demo_record" }];
            }
            if (path.startsWith("solutioncomponents?") && path.includes("solutioncomponentid")) {
                removalReads += 1;
                return removalReads === 1 ? [{ solutioncomponentid: COMPONENT_ID }] : [];
            }
            if (path.startsWith("solutioncomponents?")) {
                return [{ objectid: TABLE_ID }];
            }
            if (path.startsWith("accounts?")) {
                return [{ accountid: ROW_ID, name: "Example", "@odata.etag": ROW_ETAG }];
            }
            return [];
        });
    });

    it.each([
        ["solution.create", {
            uniquename: "demo_solution",
            friendlyName: "Demo",
            publisherId: SOLUTION_ID,
        }],
        ["solution.component.add", {
            solutionId: SOLUTION_ID,
            componentType: 29,
            objectId: COMPONENT_ID,
        }],
        ["solution.component.remove", {
            solutionId: SOLUTION_ID,
            componentType: 29,
            objectId: COMPONENT_ID,
        }],
        ["solution.version", { solutionId: SOLUTION_ID, version: "1.2.3.5" }],
        ["table.row.list", { entitySet: "accounts", top: 5 }],
        ["table.row.get", { entitySet: "accounts", id: ROW_ID }],
        ["table.row.create", { entitySet: "accounts", fields: { name: "Example" } }],
        ["table.row.update", { entitySet: "accounts", id: ROW_ID, fields: { name: "Updated" }, etag: ROW_ETAG }],
        ["table.create", {
            solutionId: SOLUTION_ID,
            logicalName: "demo_record",
            displayName: "Record",
            pluralDisplayName: "Records",
            languageCode: 1033,
            primaryName: { logicalName: "demo_name", displayName: "Name", maxLength: 100 },
            columns: [],
        }],
        ["table.column.add", {
            solutionId: SOLUTION_ID,
            logicalName: "demo_record",
            languageCode: 1033,
            column: { logicalName: "demo_note", displayName: "Note", type: "string", maxLength: 100 },
        }],
    ])("%s uses the context provider for every Dataverse and paging request", async (id, input) => {
        const result = await runCommand(id, input, {
            context,
            confirmedWrite: true,
            confirmedCritical: true,
        });
        expect(result.ok).toBe(true);
        expectEveryRequestToUseProvider();
    });

    it("passes the same provider through every actual paged Dataverse request", async () => {
        const secondRow = { accountid: "00000000-0000-4000-8000-000000000005" };
        dvMock.mockReset()
            .mockResolvedValueOnce({
                status: 200,
                etag: null,
                body: {
                    value: [{ accountid: ROW_ID }],
                    "@odata.nextLink": "https://org.example/api/data/v9.2/accounts?$skiptoken=page2",
                },
            })
            .mockResolvedValueOnce({
                status: 200,
                etag: null,
                body: {
                    value: [secondRow],
                    "@odata.nextLink": "https://org.example/api/data/v9.2/accounts?$skiptoken=page3",
                },
            });
        const { allPages } = await vi.importActual<typeof import("../../lib/dataverse/paging.js")>(
            "../../lib/dataverse/paging.js",
        );

        const rows = await allPages("accounts?$top=2", 2, { tokenProvider: provider });

        expect(rows).toEqual([{ accountid: ROW_ID }, secondRow]);
        expect(dvMock).toHaveBeenCalledTimes(2);
        for (const call of dvMock.mock.calls as unknown[][]) {
            expect((call[2] as { tokenProvider?: TokenProvider } | undefined)?.tokenProvider).toBe(provider);
        }
    });
});
