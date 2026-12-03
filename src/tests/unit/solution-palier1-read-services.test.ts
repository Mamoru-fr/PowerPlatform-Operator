import { beforeEach, describe, expect, it, vi } from "vitest";

const allPagesMock = vi.hoisted(() => vi.fn());
const dvMock = vi.hoisted(() => vi.fn());

vi.mock("../../lib/dataverse/paging.js", () => ({
    allPages: (...args: unknown[]) => allPagesMock(...args),
}));
vi.mock("../../lib/dataverse/client.js", () => ({
    dv: (...args: unknown[]) => dvMock(...args),
}));

import {
    inspectSolutionApp,
    inspectSolutionWebresource,
    listSolutionApps,
    listSolutionBots,
    listSolutionOptionSets,
    listSolutionRoles,
    listSolutionViews,
    listSolutionWebresources,
} from "../../lib/resources.js";

const SOLUTION_ID = "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b";
const APP_ID = "c1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const CANVAS_ID = "e1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const RESOURCE_ID = "a1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const VIEW_ID = "f1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const OPTION_SET_ID = "d1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const ROLE_ID = "b1b1b832-cc2e-42d2-8e33-05a6eabc1234";
const PROFILE_ID = "a2b1b832-cc2e-42d2-8e33-05a6eabc1234";
const BOT_ID = "c2b1b832-cc2e-42d2-8e33-05a6eabc1234";
const BOT_COMPONENT_ID = "e2b1b832-cc2e-42d2-8e33-05a6eabc1234";

function componentIdFilter(path: string, type: number): boolean {
    return path.startsWith("solutioncomponents?") &&
        decodeURIComponent(path).includes(`componenttype eq ${type}`);
}

describe("solution palier 1 read services", () => {
    beforeEach(() => {
        allPagesMock.mockReset();
        dvMock.mockReset();
    });

    it("lists app, webresource, view, option set, role, and bot components by solution", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (componentIdFilter(path, 80)) return [{ objectid: APP_ID }];
            if (componentIdFilter(path, 300)) return [{ objectid: CANVAS_ID }];
            if (componentIdFilter(path, 61)) return [{ objectid: RESOURCE_ID }];
            if (componentIdFilter(path, 26)) return [{ objectid: VIEW_ID }];
            if (componentIdFilter(path, 9)) return [{ objectid: OPTION_SET_ID }];
            if (componentIdFilter(path, 20)) return [{ objectid: ROLE_ID }];
            if (componentIdFilter(path, 70)) return [{ objectid: PROFILE_ID }];
            if (componentIdFilter(path, 10218)) return [{ objectid: BOT_ID }];
            if (componentIdFilter(path, 10219)) return [{ objectid: BOT_COMPONENT_ID }];
            if (path.startsWith("appmodules?")) {
                return [{ appmoduleid: APP_ID, name: "Model app", uniquename: "model_app" }];
            }
            if (path.startsWith("canvasapps?")) {
                return [{ canvasappid: CANVAS_ID, name: "Canvas app", status: 1 }];
            }
            if (path.startsWith("webresourceset?")) {
                return [{ webresourceid: RESOURCE_ID, name: "sample.js", webresourcetype: 3 }];
            }
            if (path.startsWith("savedqueries?")) {
                return [{ savedqueryid: VIEW_ID, name: "Active rows", returnedtypecode: "account" }];
            }
            if (path.startsWith("roles?")) {
                return [{ roleid: ROLE_ID, name: "Reader" }];
            }
            if (path.startsWith("fieldsecurityprofiles?")) {
                return [{ fieldsecurityprofileid: PROFILE_ID, name: "Field reader" }];
            }
            if (path.startsWith("bots?")) {
                return [{ botid: BOT_ID, name: "Assistant", schemaname: "sample_bot" }];
            }
            if (path.startsWith("botcomponents?")) {
                return [{ botcomponentid: BOT_COMPONENT_ID, name: "Topic", _parentbotid_value: BOT_ID }];
            }
            throw new Error(`unexpected Dataverse request: ${path}`);
        });
        dvMock.mockResolvedValue({
            body: {
                MetadataId: OPTION_SET_ID,
                Name: "sample_status",
                IsGlobal: true,
                OptionSetType: "Picklist",
                Options: [{ Value: 1, Label: { UserLocalizedLabel: { Label: "Open" } } }],
            },
        });

        await expect(listSolutionApps(SOLUTION_ID)).resolves.toEqual([
            { kind: "canvas", id: CANVAS_ID, name: "Canvas app", uniqueName: null },
            { kind: "model-driven", id: APP_ID, name: "Model app", uniqueName: "model_app" },
        ]);
        await expect(listSolutionWebresources(SOLUTION_ID)).resolves.toEqual([
            { id: RESOURCE_ID, name: "sample.js", type: 3 },
        ]);
        await expect(listSolutionViews(SOLUTION_ID)).resolves.toEqual([
            { id: VIEW_ID, name: "Active rows", target: "account" },
        ]);
        await expect(listSolutionOptionSets(SOLUTION_ID)).resolves.toEqual([
            {
                id: OPTION_SET_ID,
                name: "sample_status",
                isGlobal: true,
                type: "Picklist",
                options: [{ Value: 1, Label: { UserLocalizedLabel: { Label: "Open" } } }],
            },
        ]);
        await expect(listSolutionRoles(SOLUTION_ID)).resolves.toEqual([
            { kind: "field-security-profile", id: PROFILE_ID, name: "Field reader" },
            { kind: "role", id: ROLE_ID, name: "Reader" },
        ]);
        await expect(listSolutionBots(SOLUTION_ID)).resolves.toEqual([
            {
                id: BOT_ID,
                name: "Assistant",
                uniqueName: "sample_bot",
                components: [{ id: BOT_COMPONENT_ID, name: "Topic" }],
            },
        ]);
        const botComponentsQuery = allPagesMock.mock.calls
            .map(([path]) => String(path))
            .find((path) => path.startsWith("botcomponents?"));
        expect(botComponentsQuery).toContain("$select=botcomponentid,name,_parentbotid_value");
        expect(botComponentsQuery).not.toContain("_botid_value");
    });

    it("inspects model-driven apps and webresources through targeted reads", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.startsWith("appelements?")) {
                return [{ appelementid: VIEW_ID, name: "Sitemap root" }];
            }
            if (path.startsWith("appsettings?")) {
                return [{ appsettingid: OPTION_SET_ID, displayname: "Setting", value: "enabled" }];
            }
            throw new Error(`unexpected Dataverse request: ${path}`);
        });
        dvMock.mockImplementation(async (path: string) => {
            if (path.startsWith(`appmodules(${APP_ID})?`)) {
                return { body: { appmoduleid: APP_ID, name: "Model app", uniquename: "model_app", appmodulexmlmanaged: "<App/>" } };
            }
            if (path.startsWith(`webresourceset(${RESOURCE_ID})?`)) {
                return { body: { webresourceid: RESOURCE_ID, name: "sample.js", displayname: "Sample", webresourcetype: 3, content: "YmFzZTY0" } };
            }
            throw new Error(`unexpected Dataverse request: ${path}`);
        });

        await expect(inspectSolutionApp(APP_ID, "model-driven")).resolves.toEqual({
            kind: "model-driven",
            app: { id: APP_ID, name: "Model app", uniqueName: "model_app" },
            sitemap: "<App/>",
            appElements: [{ appelementid: VIEW_ID, name: "Sitemap root" }],
            appSettings: [{ appsettingid: OPTION_SET_ID, displayname: "Setting", value: "enabled" }],
        });
        const appElementsQuery = allPagesMock.mock.calls
            .map(([path]) => String(path))
            .find((path) => path.startsWith("appelements?"));
        expect(appElementsQuery).toContain("$select=appelementid,name,objectid,uniquename,_parentappmoduleid_value");
        expect(appElementsQuery).not.toContain("objectidtype");
        await expect(inspectSolutionWebresource(RESOURCE_ID)).resolves.toEqual({
            meta: { id: RESOURCE_ID, name: "sample.js", displayName: "Sample", type: 3 },
            content: "YmFzZTY0",
        });
    });

    it("inspects canvas app status without requesting model-driven metadata", async () => {
        dvMock.mockResolvedValue({
            body: { canvasappid: CANVAS_ID, name: "Canvas app", displayname: "Canvas display", status: 1 },
        });

        await expect(inspectSolutionApp(CANVAS_ID, "canvas")).resolves.toEqual({
            kind: "canvas",
            app: {
                id: CANVAS_ID,
                name: "Canvas app",
                displayName: "Canvas display",
                status: 1,
            },
        });
        expect(dvMock).toHaveBeenCalledWith(
            `canvasapps(${CANVAS_ID})?$select=canvasappid,name,displayname,status`,
        );
    });

    it("rejects malformed ids before making Dataverse requests", async () => {
        await expect(listSolutionApps("not-a-guid")).rejects.toThrow();
        await expect(inspectSolutionApp("not-a-guid", "model-driven")).rejects.toThrow();
        await expect(inspectSolutionWebresource("not-a-guid")).rejects.toThrow();
        expect(allPagesMock).not.toHaveBeenCalled();
        expect(dvMock).not.toHaveBeenCalled();
    });
});
