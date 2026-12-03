import { beforeEach, describe, expect, it, vi } from "vitest";

const allPagesMock = vi.hoisted(() => vi.fn());

vi.mock("../../lib/dataverse/paging.js", () => ({
    allPages: (...args: unknown[]) => allPagesMock(...args),
}));

import { listPowerPagesTree } from "../../lib/resources.js";
import { getCommandRegistry } from "../../application/default-registry.js";
import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import type { AccessToken } from "@azure/identity";

const SOLUTION_ID = "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b";
const SITE_ID = "c1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const ROOT_ID = "e1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const CHILD_ID = "a1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const ORPHAN_ID = "f1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const MISSING_PARENT_ID = "d1b1b832-cc2e-42d2-8e33-05a6eabc1234";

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

describe("Power Pages site tree", () => {
    beforeEach(() => {
        allPagesMock.mockReset();
    });

    it("builds the site-to-page hierarchy without returning page content", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("solutioncomponents?")) {
                return [{ objectid: SITE_ID, componenttype: 10414 }];
            }
            if (path.startsWith("powerpagesites?")) {
                return [{ powerpagesiteid: SITE_ID, name: "Test portal" }];
            }
            if (path.startsWith("powerpagecomponents?")) {
                return [
                    {
                        powerpagecomponentid: ROOT_ID,
                        name: "Home component",
                        powerpagecomponenttype: 2,
                        content: JSON.stringify({
                            title: "Home",
                            partialurl: "home",
                            isroot: true,
                            displayorder: 0,
                            copy: "Do not return this page body",
                        }),
                    },
                    {
                        powerpagecomponentid: CHILD_ID,
                        name: "About component",
                        powerpagecomponenttype: 2,
                        content: JSON.stringify({
                            title: "About",
                            partialurl: "about",
                            parentpageid: ROOT_ID,
                            displayorder: 1,
                            copy: "Do not return this page body either",
                        }),
                    },
                ];
            }
            throw new Error(`unexpected Dataverse request: ${path}`);
        });

        const result = await listPowerPagesTree(SOLUTION_ID);

        expect(result).toEqual({
            sites: [{
                id: SITE_ID,
                name: "Test portal",
                pages: [{
                    id: ROOT_ID,
                    name: "Home component",
                    title: "Home",
                    partialUrl: "home",
                    displayOrder: 0,
                    isRoot: true,
                    children: [{
                        id: CHILD_ID,
                        name: "About component",
                        title: "About",
                        partialUrl: "about",
                        displayOrder: 1,
                        isRoot: false,
                        children: [],
                    }],
                }],
            }],
            orphanedPages: [],
        });
        expect(JSON.stringify(result)).not.toContain("page body");
        expect(decodeURIComponent(String(allPagesMock.mock.calls[0]?.[0]))).toContain("componenttype eq 10414");
        expect(decodeURIComponent(String(allPagesMock.mock.calls[2]?.[0]))).toContain("powerpagecomponenttype eq 2");
    });

    it("keeps pages with an unresolved parent explicit instead of promoting them to roots", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("solutioncomponents?")) {
                return [{ objectid: SITE_ID, componenttype: 10414 }];
            }
            if (path.startsWith("powerpagesites?")) {
                return [{ powerpagesiteid: SITE_ID, name: "Test portal" }];
            }
            if (path.startsWith("powerpagecomponents?")) {
                return [{
                    powerpagecomponentid: ORPHAN_ID,
                    name: "Orphan component",
                    powerpagecomponenttype: 2,
                    content: JSON.stringify({ title: "Orphan", parentpageid: MISSING_PARENT_ID }),
                }];
            }
            throw new Error(`unexpected Dataverse request: ${path}`);
        });

        const result = await listPowerPagesTree(SOLUTION_ID);

        expect(result.sites[0]?.pages).toEqual([]);
        expect(result.orphanedPages).toEqual([{
            siteId: SITE_ID,
            page: expect.objectContaining({ id: ORPHAN_ID, title: "Orphan" }),
            parentPageId: MISSING_PARENT_ID,
        }]);
    });

    it("rejects malformed page content instead of returning an incomplete tree", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("solutioncomponents?")) {
                return [{ objectid: SITE_ID, componenttype: 10414 }];
            }
            if (path.startsWith("powerpagesites?")) {
                return [{ powerpagesiteid: SITE_ID, name: "Test portal" }];
            }
            if (path.startsWith("powerpagecomponents?")) {
                return [{
                    powerpagecomponentid: ROOT_ID,
                    name: "Home component",
                    powerpagecomponenttype: 2,
                    content: "{",
                }];
            }
            throw new Error(`unexpected Dataverse request: ${path}`);
        });

        await expect(listPowerPagesTree(SOLUTION_ID)).rejects.toThrow("invalid page content");
    });

    it("rejects cyclic page relationships", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("solutioncomponents?")) {
                return [{ objectid: SITE_ID, componenttype: 10414 }];
            }
            if (path.startsWith("powerpagesites?")) {
                return [{ powerpagesiteid: SITE_ID, name: "Test portal" }];
            }
            if (path.startsWith("powerpagecomponents?")) {
                return [
                    {
                        powerpagecomponentid: ROOT_ID,
                        name: "First",
                        powerpagecomponenttype: 2,
                        content: JSON.stringify({ parentpageid: CHILD_ID }),
                    },
                    {
                        powerpagecomponentid: CHILD_ID,
                        name: "Second",
                        powerpagecomponenttype: 2,
                        content: JSON.stringify({ parentpageid: ROOT_ID }),
                    },
                ];
            }
            throw new Error(`unexpected Dataverse request: ${path}`);
        });

        await expect(listPowerPagesTree(SOLUTION_ID)).rejects.toThrow("hierarchy contains a cycle");
    });
});

describe("powerpages.tree READ command", () => {
    it("requires a solution id and is registered as READ", async () => {
        const result = await runCommand("powerpages.tree", {}, { context });

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("SOLUTION_ID_MISSING");
        }
        expect(getCommandRegistry().list().find((command) => command.id === "powerpages.tree")?.effect).toBe("READ");
    });
});
