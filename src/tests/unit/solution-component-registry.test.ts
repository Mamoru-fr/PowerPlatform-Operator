import "./write-test-store.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rm } from "node:fs/promises";
import { buildComponentTypeRegistry, describeType, registry } from "../../lib/registry.js";

const allPagesMock = vi.hoisted(() => vi.fn());
const dvMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/paging.js", () => ({
    allPages: (...args: unknown[]) => allPagesMock(...args),
}));
vi.mock("../../lib/dataverse/client.js", () => ({
    dv: (...args: unknown[]) => dvMock(...args),
}));

import { exploreSolution } from "../../lib/solution-explorer.js";

const SOLUTION_ID = "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b";
let outputDir: string | undefined;

beforeEach(() => {
    allPagesMock.mockReset();
    dvMock.mockReset();
    outputDir = undefined;

    dvMock.mockImplementation(async (path: string) => {
        if (path.startsWith("solutions(")) {
            return { body: { solutionid: SOLUTION_ID, uniquename: "SampleSolution" } };
        }
        if (path.startsWith("GlobalOptionSetDefinitions")) {
            return {
                body: {
                    Options: [
                        { Value: 401, Label: { UserLocalizedLabel: { Label: "AI Project" } } },
                    ],
                },
            };
        }
        throw new Error(`unexpected Dataverse request: ${path}`);
    });
    allPagesMock.mockImplementation(async (path: string) => {
        if (path.includes("solutioncomponents")) {
            return [
                { objectid: "page-component-id", componenttype: 10413 },
                { objectid: "site-id", componenttype: 10414 },
                { objectid: "ai-project-id", componenttype: 401 },
            ];
        }
        if (path.includes("EntityDefinitions")) {
            return [
                {
                    ObjectTypeCode: 10413,
                    LogicalName: "powerpagecomponent",
                    EntitySetName: "powerpagecomponents",
                    PrimaryIdAttribute: "powerpagecomponentid",
                    DisplayName: { UserLocalizedLabel: { Label: "Site Component" } },
                },
                {
                    ObjectTypeCode: 10414,
                    LogicalName: "powerpagesite",
                    EntitySetName: "powerpagesites",
                    PrimaryIdAttribute: "powerpagesiteid",
                    DisplayName: { UserLocalizedLabel: { Label: "Power Pages Site" } },
                },
            ];
        }
        throw new Error(`unexpected Dataverse paging request: ${path}`);
    });
});

afterEach(async () => {
    if (outputDir) {
        await rm(outputDir, { recursive: true, force: true });
    }
});

describe("solution component type registry", () => {
    it("resolves modern component types from EntityDefinitions metadata", () => {
        const typeRegistry = buildComponentTypeRegistry([], [
            {
                ObjectTypeCode: 10413,
                LogicalName: "powerpagecomponent",
                EntitySetName: "powerpagecomponents",
                PrimaryIdAttribute: "powerpagecomponentid",
                DisplayName: {
                    UserLocalizedLabel: { Label: "Site Component" },
                },
            },
        ]);

        expect(typeRegistry.get(10413)).toEqual({
            type: 10413,
            kind: "powerpagecomponent",
            label: "Site Component",
            entitySet: "powerpagecomponents",
            idField: "powerpagecomponentid",
        });
    });

    describe("solution.explore component type discovery", () => {
        it("resolves modern and legacy component codes without unknown groups", async () => {
            const result = await exploreSolution(SOLUTION_ID);
            outputDir = result.dir;

            expect(result.summary.componentCount).toBe(3);
            expect(result.summary.counts).toEqual({
                powerpagecomponent: 1,
                powerpagesite: 1,
                aiProject: 1,
            });
            expect(result.summary.unresolvedTypes).toEqual([]);
            expect(dvMock).toHaveBeenCalledWith(
                "GlobalOptionSetDefinitions(Name='componenttype')?$Select=Options",
            );
            expect(allPagesMock).toHaveBeenCalledWith(
                "EntityDefinitions?$select=ObjectTypeCode,LogicalName,EntitySetName,PrimaryIdAttribute,PrimaryNameAttribute,DisplayName,IsCustomEntity,OwnershipType",
            );
            expect(allPagesMock.mock.calls.filter(([path]) => String(path).includes("EntityDefinitions"))).toHaveLength(1);
        });

        it("does not fetch component metadata when every type is already registered", async () => {
            allPagesMock.mockImplementation(async (path: string) => {
                if (path.includes("solutioncomponents")) {
                    return [{ objectid: "workflow-id", componenttype: 29 }];
                }
                if (path.startsWith("workflows?")) {
                    return [];
                }
                throw new Error(`unexpected Dataverse paging request: ${path}`);
            });

            const result = await exploreSolution(SOLUTION_ID);
            outputDir = result.dir;

            expect(result.summary.counts.workflow).toBe(1);
            expect(dvMock).not.toHaveBeenCalledWith(
                "GlobalOptionSetDefinitions(Name='componenttype')?$Select=Options",
            );
        });

        it("fails explicitly when componenttype metadata is malformed", async () => {
            dvMock.mockImplementation(async (path: string) => {
                if (path.startsWith("solutions(")) {
                    return { body: { solutionid: SOLUTION_ID, uniquename: "SampleSolution" } };
                }
                if (path.startsWith("GlobalOptionSetDefinitions")) {
                    return { body: {} };
                }
                throw new Error(`unexpected Dataverse request: ${path}`);
            });

            await expect(exploreSolution(SOLUTION_ID)).rejects.toThrow(
                "Dataverse componenttype metadata did not include its Options.",
            );
        });
    });

    it("uses componenttype option labels when no entity metadata is available", () => {
        const typeRegistry = buildComponentTypeRegistry([
            {
                Value: 401,
                Label: {
                    UserLocalizedLabel: { Label: "AI Project" },
                },
            },
        ], []);

        expect(typeRegistry.get(401)).toEqual({
            type: 401,
            kind: "aiProject",
            label: "AI Project",
        });
    });

    it("prefers entity metadata over the legacy label for overlapping codes", () => {
        const typeRegistry = buildComponentTypeRegistry([
            {
                Value: 401,
                Label: {
                    UserLocalizedLabel: { Label: "AI Project" },
                },
            },
        ], [
            {
                ObjectTypeCode: 401,
                LogicalName: "msdyn_aimodel",
                DisplayName: {
                    UserLocalizedLabel: { Label: "AI Model" },
                },
            },
        ]);

        expect(typeRegistry.get(401)).toEqual({
            type: 401,
            kind: "msdyn_aimodel",
            label: "AI Model",
        });
    });

    it("resolves representative historical and modern component types", () => {
        const componentTypes = [
            10413, 10338, 29, 1, 9, 61, 10156, 26, 401,
        ];
        const entityDefinitions = componentTypes
            .filter((type) => type >= 10000)
            .map((type) => type === 10156
                ? {
                    ObjectTypeCode: type,
                    LogicalName: "connectionreference",
                    EntitySetName: "connectionreferences",
                    PrimaryIdAttribute: "connectionreferenceid",
                    DisplayName: {
                        UserLocalizedLabel: { Label: "Connection Reference" },
                    },
                }
                : {
                    ObjectTypeCode: type,
                    LogicalName: `component_${type}`,
                    EntitySetName: `components_${type}`,
                    PrimaryIdAttribute: `component_${type}id`,
                    DisplayName: {
                        UserLocalizedLabel: { Label: `Component ${type}` },
                    },
                });
        const componentTypeOptions = componentTypes
            .filter((type) => !registry.has(type) && type < 10000)
            .map((type) => ({
                Value: type,
                Label: {
                    UserLocalizedLabel: { Label: `Component ${type}` },
                },
            }));
        const typeRegistry = buildComponentTypeRegistry(componentTypeOptions, entityDefinitions);

        expect(componentTypes.every((type) => typeRegistry.has(type))).toBe(true);
        expect(new Set(componentTypes.map((type) => typeRegistry.get(type)?.kind)).size).toBe(componentTypes.length);
        expect(typeRegistry.get(10156)).toMatchObject({
            kind: "connectionReference",
            label: "Connection Reference",
            entitySet: "connectionreferences",
        });
    });

    it("preserves established static mappings and leaves genuinely unresolved codes visible", () => {
        const typeRegistry = buildComponentTypeRegistry([], [
            {
                ObjectTypeCode: 29,
                LogicalName: "customworkflow",
                EntitySetName: "workflows",
                PrimaryIdAttribute: "workflowid",
                DisplayName: {
                    UserLocalizedLabel: { Label: "Custom Workflow" },
                },
            },
        ]);

        expect(typeRegistry.get(29)).toEqual({
            type: 29,
            kind: "workflow",
            label: "Workflow/Process",
            entitySet: "workflows",
            idField: "workflowid",
        });
        expect(typeRegistry.has(99999)).toBe(false);
        expect(describeType(99999).kind).toBe("unknown");
    });
});
