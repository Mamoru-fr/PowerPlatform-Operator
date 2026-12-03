import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FlowFragment, WorkspaceIndex } from "../../lib/workspace/model.js";

const mocks = vi.hoisted(() => ({
    mkdir: vi.fn(), read: vi.fn(), write: vi.fn(), pages: vi.fn(),
    catalog: vi.fn(), meta: vi.fn(), flow: vi.fn(), importer: vi.fn(), graph: vi.fn(),
}));
vi.mock("node:fs/promises", () => ({ mkdir: mocks.mkdir }));
vi.mock("../../lib/core/json.js", () => ({ readJsonFile: mocks.read, writeJsonFile: mocks.write }));
vi.mock("../../lib/core/config.js", () => ({ config: { outputDir: "offline-workspace" } }));
vi.mock("../../lib/dataverse/paging.js", () => ({ allPages: mocks.pages }));
vi.mock("../../lib/workspace/canonical.js", () => ({ loadTableCatalog: mocks.catalog }));
vi.mock("../../lib/flows/repository.js", () => ({ getFlowMeta: mocks.meta, getFlow: mocks.flow }));
vi.mock("../../lib/ir/importer.js", () => ({ importFlowToIR: mocks.importer }));
vi.mock("../../lib/workspace/graph.js", () => ({ buildWorkspaceGraph: mocks.graph }));

import { flowCategory } from "../../lib/workspace/categories.js";
import { buildSolutionIndex } from "../../lib/workspace/indexer.js";
import { inspectImpact } from "../../lib/workspace/impact.js";

const FIRST = "00000000-0000-4000-8000-000000000003";
const SECOND = "00000000-0000-4000-8000-000000000006";
const SOLUTION = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const table = { id: "table:demo", canonicalId: "table:demo", type: "dataverse.table", aliases: [] };

function fragment(flowId: string, category?: FlowFragment["category"]): FlowFragment {
    return {
        flowId, flowName: flowId, category, etag: "same", risk: "LOW",
        nodes: [{ id: `flow:${flowId}`, canonicalId: `flow:${flowId}`, type: "flow", aliases: [], category }],
        edges: [],
    };
}
function cachedIndex(first?: FlowFragment["category"], second?: FlowFragment["category"]): WorkspaceIndex {
    const flows = { [FIRST]: fragment(FIRST, first), [SECOND]: fragment(SECOND, second) };
    return {
        version: 1, solutionId: SOLUTION, generatedAt: "", flows,
        nodes: [table, ...Object.values(flows).flatMap(flow => flow.nodes)],
        detailedEdges: [], errors: [],
        impactEdges: [{
            from: `flow:${FIRST}`, to: table.id, kind: "WRITES", occurrences: 3,
            sites: [FIRST, SECOND, "00000000-0000-4000-8000-000000000008"].map(flowId => ({ flowId, flowName: flowId })),
        }],
        summary: { flows: 2, nodes: 3, detailedEdges: 0, impactEdges: 1, cachedFlows: 0, refreshedFlows: 0, byKind: {}, byType: {} },
    };
}

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("TEST_FLOW_ID", FIRST);
    mocks.pages.mockResolvedValue([{ objectid: FIRST }, { objectid: SECOND }]);
    mocks.catalog.mockResolvedValue(new Map());
    mocks.meta.mockResolvedValue({ etag: "same" });
    mocks.read.mockResolvedValue(cachedIndex("BUSINESS", "TEST"));
});
afterEach(() => vi.unstubAllEnvs());

describe("required workspace classification", () => {
    it.each([undefined, "", "   ", "not-a-guid"])("rejects configuration %s before index I/O", async value => {
        vi.stubEnv("TEST_FLOW_ID", value);
        await expect(buildSolutionIndex(SOLUTION)).rejects.toThrow(value?.trim() ? /Invalid GUID/ : /Missing TEST_FLOW_ID/);
        for (const mock of Object.values(mocks)) expect(mock).not.toHaveBeenCalled();
        expect(() => flowCategory(FIRST)).toThrow();
        expect(() => inspectImpact(cachedIndex(), "absent")).toThrow();
    });

    it("normalizes the configured GUID and does not infer BUSINESS", () => {
        vi.stubEnv("TEST_FLOW_ID", ` ${FIRST.toUpperCase()} `);
        expect(flowCategory(FIRST.toUpperCase())).toBe("TEST");
        expect(flowCategory(SECOND)).toBe("UNKNOWN");
    });

    it.each([
        [undefined, undefined], ["BUSINESS", "TEST"], ["TEST", "BUSINESS"],
    ] as const)("reclassifies cached fragment and node categories %s/%s on rotation", async (first, second) => {
        mocks.read.mockResolvedValue(cachedIndex(first, second));
        const initial = await buildSolutionIndex(SOLUTION);
        expect(initial.index.flows[FIRST]?.category).toBe("TEST");
        expect(initial.index.flows[SECOND]?.category).toBe("UNKNOWN");
        vi.stubEnv("TEST_FLOW_ID", SECOND);
        mocks.read.mockResolvedValue(initial.index);
        const rotated = await buildSolutionIndex(SOLUTION);
        expect(rotated.index.flows[FIRST]?.category).toBe("UNKNOWN");
        expect(rotated.index.flows[SECOND]?.category).toBe("TEST");
        expect(rotated.index.flows[FIRST]?.nodes[0]?.category).toBe("UNKNOWN");
        expect(rotated.index.nodes.find(node => node.id === `flow:${SECOND}`)?.category).toBe("TEST");
        expect(rotated.index.summary.cachedFlows).toBe(2);
        expect(mocks.flow).not.toHaveBeenCalled();
        expect(mocks.write).toHaveBeenLastCalledWith(expect.any(String), rotated.index);
    });

    it("classifies newly downloaded flows and their nodes", async () => {
        mocks.read.mockRejectedValue(new Error("no cache"));
        mocks.flow.mockImplementation(async (flowId: string) => ({
            etag: "new", body: { workflowid: flowId, name: flowId, clientdata: "{}" },
        }));
        mocks.importer.mockImplementation((flowId: string) => ({ flowId, risk: "LOW" }));
        mocks.graph.mockImplementation((ir: { flowId: string }) => ({
            nodes: [{ id: `flow:${ir.flowId}`, type: "flow", name: ir.flowId }], edges: [],
        }));
        const { index } = await buildSolutionIndex(SOLUTION);
        expect(index.flows[FIRST]?.category).toBe("TEST");
        expect(index.flows[SECOND]?.category).toBe("UNKNOWN");
        expect(index.flows[SECOND]?.nodes[0]?.category).toBe("UNKNOWN");
        expect(index.summary.refreshedFlows).toBe(2);
    });

    it("reclassifies child-flow nodes on rotation without mutating the old cache", async () => {
        const index = cachedIndex("BUSINESS", "TEST");
        index.flows[SECOND]?.nodes.push({
            id: `powerautomate.flow:${FIRST}`, canonicalId: `powerautomate.flow:${FIRST}`,
            type: "powerautomate.flow", aliases: [], category: "BUSINESS",
        });
        mocks.read.mockResolvedValue(index);
        const initial = await buildSolutionIndex(SOLUTION);
        expect(initial.index.flows[SECOND]?.nodes[1]?.category).toBe("TEST");
        vi.stubEnv("TEST_FLOW_ID", SECOND);
        mocks.read.mockResolvedValue(initial.index);
        const rotated = await buildSolutionIndex(SOLUTION);
        expect(rotated.index.flows[SECOND]?.nodes[1]?.category).toBe("UNKNOWN");
        expect(initial.index.flows[SECOND]?.nodes[1]?.category).toBe("TEST");
    });

    it("excludes a TEST-only relation without trusting or requiring cached fragments", () => {
        const index = cachedIndex();
        index.flows = {};
        const edge = index.impactEdges[0];
        if (!edge) throw new Error("missing synthetic edge");
        edge.sites = [{ flowId: FIRST.toUpperCase(), flowName: "Synthetic test" }];
        edge.occurrences = 1;
        const impact = inspectImpact(index, table.id);
        expect(impact.sites).toEqual([]);
        expect(impact.incoming).toEqual({});
        expect(impact.riskSurface).toBe("LOW");
        expect(impact.excludedTestSites).toHaveLength(1);
        expect(inspectImpact(index, table.id, undefined, { includeTestFlows: true }).riskSurface).toBe("HIGH");
    });

    it("impact ignores stale BUSINESS/TEST and retains unknown sites across rotation", () => {
        const index = cachedIndex("BUSINESS", "TEST");
        const initial = inspectImpact(index, table.id);
        expect(initial.sites?.map(site => site.flowId)).toEqual([SECOND, "00000000-0000-4000-8000-000000000008"]);
        expect(initial.riskSurface).toBe("HIGH");
        expect(initial.incoming?.WRITES?.occurrences).toBe(2);
        expect(initial.excludedTestSites?.map(site => site.flowId)).toEqual([FIRST]);
        expect(inspectImpact(index, `flow:${FIRST}`).resources?.[0]?.category).toBe("TEST");
        vi.stubEnv("TEST_FLOW_ID", SECOND);
        const rotated = inspectImpact(index, table.id);
        expect(rotated.sites?.map(site => site.flowId)).toEqual([FIRST, "00000000-0000-4000-8000-000000000008"]);
        expect(inspectImpact(index, `flow:${FIRST}`).resources?.[0]?.category).toBe("UNKNOWN");
        expect(inspectImpact(index, table.id, undefined, { includeTestFlows: true }).sites).toHaveLength(3);
    });
});
