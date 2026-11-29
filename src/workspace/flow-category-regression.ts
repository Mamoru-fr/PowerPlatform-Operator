import { flowCategory } from "./categories.js";
import { inspectImpact } from "./impact.js";
import type { WorkspaceIndex } from "./model.js";

/**
 * A10 — flow categories (cartographie Odyssée 6.3.2): the disposable test
 * flow must be categorised TEST and excluded from business-impact analysis
 * by default (transparency: excluded sites stay visible in the result).
 * Pure local — synthetic index, no network.
 */

function expect(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
}

const TEST_FLOW_ID = "a96ba763-2cf7-7e31-cb44-026a8a01cb1e";

// --- categorisation: deterministic, default BUSINESS ----------------------
expect(flowCategory(TEST_FLOW_ID) === "TEST", "the disposable test flow must be TEST");
expect(flowCategory("6398b085-c747-f111-bec6-0022489d401e") === "BUSINESS", "any unknown flow is BUSINESS by default");

// --- synthetic index: one resource touched by both a TEST and a BUSINESS flow
const index: WorkspaceIndex = {
  version: 1,
  solutionId: "00000000-0000-0000-0000-000000000000",
  generatedAt: "2026-01-01T00:00:00.000Z",
  nodes: [
    { id: "flow:TEST", type: "flow", name: "Test flow", canonicalId: "flow:TEST", aliases: [] },
    { id: "flow:BIZ", type: "flow", name: "Biz flow", canonicalId: "flow:BIZ", aliases: [] },
    { id: "table:agl_demande", type: "dataverse.table", name: "agl_demande", canonicalId: "table:agl_demande", aliases: [] },
  ],
  detailedEdges: [],
  impactEdges: [
    {
      from: "table:agl_demande",
      to: "table:agl_demande",
      kind: "WRITES",
      occurrences: 2,
      sites: [
        { flowId: "flow:TEST", flowName: "Test flow", nodeId: "n1" },
        { flowId: "flow:BIZ", flowName: "Biz flow", nodeId: "n2" },
      ],
    },
  ],
  flows: {
    "flow:TEST": { flowId: "flow:TEST", flowName: "Test flow", nodes: [], edges: [], risk: "LOW", category: "TEST" },
    "flow:BIZ": { flowId: "flow:BIZ", flowName: "Biz flow", nodes: [], edges: [], risk: "LOW", category: "BUSINESS" },
  },
  errors: [],
  summary: {
    flows: 2,
    nodes: 3,
    detailedEdges: 0,
    impactEdges: 1,
    cachedFlows: 0,
    refreshedFlows: 0,
    byKind: {},
    byType: {},
  },
};

// --- default: TEST flows excluded from business impact ---------------------
const business = inspectImpact(index, "agl_demande");
if (!business.found) {
    throw new Error("FAIL: resource must be found");
}
expect(business.riskSurface === "HIGH", "one BUSINESS write remains -> HIGH");
const bizFlows = Object.values(business.incoming ?? {}).flatMap((group) => (group as { flows: string[] }).flows);
expect(bizFlows.includes("Biz flow"), "BUSINESS flow still listed");
expect(!bizFlows.includes("Test flow"), "TEST flow excluded from business impact by default");
// the synthetic edge (from = to = the table) appears in both incoming and
    // outgoing, so the excluded TEST site shows up twice
    expect((business.excludedTestSites?.length ?? 0) === 2, `excluded TEST sites visible (transparency), got ${business.excludedTestSites?.length}`);

// --- opt-in: include TEST flows -------------------------------------------
const withTests = inspectImpact(index, "agl_demande", undefined, { includeTestFlows: true });
const withTestFlows = Object.values(withTests.incoming ?? {}).flatMap((group) => (group as { flows: string[] }).flows);
expect(withTestFlows.includes("Test flow"), "opt-in includes the TEST flow");

console.log("PASS: flow categories — TEST flow excluded from business impact by default, transparent opt-in");
