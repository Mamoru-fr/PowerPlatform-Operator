import "./snapshot-store.js";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { AccessToken } from "@azure/identity";

// Mock de la couche réseau : repository flows + paging Dataverse simulés,
// le reste (importer, indexer, impact) tourne réellement.
const getFlowMock = vi.hoisted(() => vi.fn());
const getFlowMetaMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/flows/repository.js", () => ({
    getFlow: (...args: unknown[]) => getFlowMock(...args),
    getFlowMeta: (...args: unknown[]) => getFlowMetaMock(...args),
    resetFetchStats: () => undefined,
    getFetchStats: () => ({ full: 0, meta: 0 }),
}));
const allPagesMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/paging.js", () => ({
    allPages: (...args: unknown[]) => allPagesMock(...args),
}));

import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import type { CommandResult } from "../../application/result.js";
import type { WorkspaceIndex } from "../../lib/workspace/model.js";
import type {
    WorkspaceGraphOutput,
    WorkspaceIndexOutput,
    ImpactInspectOutput,
} from "../../application/controllers/workspace.js";

const FLOW_ID = "00000000-0000-4000-8000-000000000001";
const SOLUTION_ID = "00000000-0000-4000-8000-000000000007";
const OTHER_SOLUTION_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const context: ApplicationContext = {
    auth: {
        tokenProvider: {
            async getToken(): Promise<AccessToken> {
                throw new Error("offline test — no token expected");
            },
            clearMemoryCache(): void {
                /* offline test */
            },
        },
    },
};

function minimalClientdata(actionValue: string): string {
    return JSON.stringify({
        properties: {
            connectionReferences: {},
            definition: {
                parameters: {
                    $connections: { "value": {} },
                },
                triggers: { manual: { type: "Request", kind: "Button", inputs: {} } },
                actions: {
                    Compose: {
                        type: "Compose",
                        runAfter: {},
                        inputs: actionValue,
                    },
                },
            },
        },
        schemaVersion: "1.0.0.0",
    });
}

const liveFlow = {
    etag: "W/\"123\"",
    body: { workflowid: FLOW_ID, name: "Flow test", statecode: 0, statuscode: 1, modifiedon: "2026-12-01T10:00:00Z", clientdata: minimalClientdata("@'premier'") },
};
const flowMeta = {
    etag: "W/\"123\"",
    body: { workflowid: FLOW_ID, name: "Flow test", statecode: 0, statuscode: 1, modifiedon: "2026-12-01T10:00:00Z" },
};

async function run<TOutput, TInput = unknown>(id: string, input: TInput): Promise<CommandResult<TOutput>> {
    return runCommand<TInput, TOutput>(id, input, { context });
}

describe("contrôleurs workspace.* et impact.inspect (offline — mock repository + paging)", () => {
    beforeEach(() => {
        vi.stubEnv("TEST_FLOW_ID", "00000000-0000-4000-8000-000000000003");
        getFlowMock.mockReset();
        getFlowMetaMock.mockReset();
        allPagesMock.mockReset();
        getFlowMock.mockResolvedValue(liveFlow);
        getFlowMetaMock.mockResolvedValue(flowMeta);
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.includes("solutioncomponents")) {
                return [{ objectid: FLOW_ID }];
            }
            if (path.includes("EntityDefinitions")) {
                return [];
            }
            throw new Error(`unexpected paging call: ${path}`);
        });
    });
    afterEach(() => vi.unstubAllEnvs());

    it("workspace.graph importe le flow et construit le graphe de workspace", async () => {
        const result = await run<WorkspaceGraphOutput>("workspace.graph", { flowId: FLOW_ID });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.nodes[0]?.id).toBe(`flow:${FLOW_ID}`);
            expect(result.data.nodes[0]?.type).toBe("flow");
            expect(result.data.summary.nodes).toBeGreaterThanOrEqual(1);
        }
        expect(getFlowMock).toHaveBeenCalledWith(FLOW_ID);
    });

    it("workspace.graph sans flowId est refusé (négatif)", async () => {
        const result = await run<WorkspaceGraphOutput>("workspace.graph", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_ID_MISSING");
        }
    });

    it("workspace.index construit l'index de la solution (1 flow, 0 erreur)", async () => {
        const result = await run<WorkspaceIndexOutput>("workspace.index", { solutionId: SOLUTION_ID });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.summary.flows).toBe(1);
            expect(result.data.errors).toHaveLength(0);
            expect(result.data.outputPath).toContain("index.json");
        }
    });

    it("workspace.index sans solutionId est refusé (négatif)", async () => {
        const result = await run<WorkspaceIndexOutput>("workspace.index", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("SOLUTION_ID_MISSING");
        }
    });

    it("workspace.index avec un solutionId non-GUID est refusé (négatif)", async () => {
        const result = await run<WorkspaceIndexOutput>("workspace.index", { solutionId: "pas-un-guid" });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("SOLUTION_ID_INVALID");
        }
    });

    it("impact.inspect résout l'impact d'une ressource indexée", async () => {
        const index: WorkspaceIndex = {
            version: 1,
            solutionId: OTHER_SOLUTION_ID,
            generatedAt: "2026-12-01T10:00:00Z",
            nodes: [
                { id: "flow:33333333-3333-4333-8333-333333333333", type: "flow", name: "Flow A", canonicalId: "flow:33333333-3333-4333-8333-333333333333", aliases: ["Flow A"] },
                { id: "dataverse.table:00000000-0000-4000-8000-000000000001", type: "dataverse.table", name: "demo_request", canonicalId: "dataverse.table:00000000-0000-4000-8000-000000000001", aliases: ["demo_request"] },
            ],
            detailedEdges: [],
            impactEdges: [
                {
                    from: "flow:33333333-3333-4333-8333-333333333333",
                    to: "dataverse.table:00000000-0000-4000-8000-000000000001",
                    kind: "WRITES",
                    occurrences: 1,
                    sites: [{ flowId: "33333333-3333-4333-8333-333333333333", flowName: "Flow A", nodeId: "actions/create_row", brick: "dataverse.createRow" }],
                },
            ],
            flows: {},
            errors: [],
            summary: { flows: 1, nodes: 2, detailedEdges: 0, impactEdges: 1, cachedFlows: 0, refreshedFlows: 1, byKind: { WRITES: 1 }, byType: { flow: 1, "dataverse.table": 1 } },
        };
        const directory = resolve(process.env.OUTPUT_DIR ?? "", "workspace-index", OTHER_SOLUTION_ID);
        await mkdir(directory, { recursive: true });
        await writeFile(resolve(directory, "index.json"), JSON.stringify(index), "utf8");

        const result = await run<ImpactInspectOutput>("impact.inspect", { solutionId: OTHER_SOLUTION_ID, query: "demo_request" });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.found).toBe(true);
            expect(result.data.riskSurface).toBe("HIGH");
        }
    });

    it("impact.inspect sans query est refusé (négatif)", async () => {
        const result = await run<ImpactInspectOutput>("impact.inspect", { solutionId: OTHER_SOLUTION_ID });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("IMPACT_QUERY_MISSING");
        }
    });

    it("impact.inspect sans index construit répond WORKSPACE_INDEX_NOT_FOUND (négatif)", async () => {
        const result = await run<ImpactInspectOutput>("impact.inspect", { solutionId: "00000000-0000-4000-8000-000000000008", query: "demo_request" });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("WORKSPACE_INDEX_NOT_FOUND");
            expect(result.suggestion).toBeTruthy();
        }
    });

    it("les workspace.* et impact.inspect READ sont enregistrés comme contrôleurs réels", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        const registry = getCommandRegistry();
        for (const id of ["workspace.graph", "workspace.index", "impact.inspect"]) {
            const descriptor = registry.list().find((command) => command.id === id);
            expect(descriptor).toBeDefined();
        }
    });
});
