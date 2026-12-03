import { flowCategory } from "./categories.js";
import { inspectImpact } from "./impact.js";
import type { WorkspaceIndex } from "./model.js";

/**
 * A10 — flow categories: the disposable test
 * flow must be categorised TEST and excluded from business-impact analysis
 * by default (transparency: excluded sites stay visible in the result).
 * Pure local — synthetic index, no network.
 */

function expect(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
}

const TEST_FLOW_ID = "00000000-0000-4000-8000-000000000003";
const UNKNOWN_FLOW_ID = "00000000-0000-4000-8000-000000000006";
process.env.TEST_FLOW_ID = TEST_FLOW_ID;

// --- categorisation: current configuration, default UNKNOWN ---------------
expect(flowCategory(TEST_FLOW_ID) === "TEST", "the disposable test flow must be TEST");
expect(flowCategory(UNKNOWN_FLOW_ID) === "UNKNOWN", "unknown flows must not be presumed BUSINESS");

// --- synthetic index with deliberately stale legacy categories -------------
const index: WorkspaceIndex = {
  version: 1,
  solutionId: "00000000-0000-0000-0000-000000000000",
  generatedAt: "2026-01-01T00:00:00.000Z",
  nodes: [
    { id: `flow:${TEST_FLOW_ID}`, type: "flow", name: "Test flow", canonicalId: `flow:${TEST_FLOW_ID}`, aliases: [] },
    { id: `flow:${UNKNOWN_FLOW_ID}`, type: "flow", name: "Unknown flow", canonicalId: `flow:${UNKNOWN_FLOW_ID}`, aliases: [] },
    { id: "table:demo_request", type: "dataverse.table", name: "demo_request", canonicalId: "table:demo_request", aliases: [] },
  ],
  detailedEdges: [],
  impactEdges: [
    {
      from: "table:demo_request",
      to: "table:demo_request",
      kind: "WRITES",
      occurrences: 2,
      sites: [
        { flowId: TEST_FLOW_ID, flowName: "Test flow", nodeId: "n1" },
        { flowId: UNKNOWN_FLOW_ID, flowName: "Unknown flow", nodeId: "n2" },
      ],
    },
  ],
  flows: {
    [TEST_FLOW_ID]: { flowId: TEST_FLOW_ID, flowName: "Test flow", nodes: [], edges: [], risk: "LOW", category: "BUSINESS" },
    [UNKNOWN_FLOW_ID]: { flowId: UNKNOWN_FLOW_ID, flowName: "Unknown flow", nodes: [], edges: [], risk: "LOW", category: "TEST" },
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
const business = inspectImpact(index, "demo_request");
if (!business.found) {
    throw new Error("FAIL: resource must be found");
}
expect(business.riskSurface === "HIGH", "one UNKNOWN write remains -> HIGH");
const bizFlows = Object.values(business.incoming ?? {}).flatMap((group) => (group as { flows: string[] }).flows);
expect(bizFlows.includes("Unknown flow"), "UNKNOWN flow still listed");
expect(!bizFlows.includes("Test flow"), "TEST flow excluded from business impact by default");
// the synthetic edge (from = to = the table) appears in both incoming and
    // outgoing, so the excluded TEST site shows up twice
    expect((business.excludedTestSites?.length ?? 0) === 2, `excluded TEST sites visible (transparency), got ${business.excludedTestSites?.length}`);

// --- opt-in: include TEST flows -------------------------------------------
const withTests = inspectImpact(index, "demo_request", undefined, { includeTestFlows: true });
const withTestFlows = Object.values(withTests.incoming ?? {}).flatMap((group) => (group as { flows: string[] }).flows);
expect(withTestFlows.includes("Test flow"), "opt-in includes the TEST flow");

process.env.TEST_FLOW_ID = UNKNOWN_FLOW_ID;
const rotated = inspectImpact(index, "demo_request");
expect(rotated.sites?.every(site => site.flowId === TEST_FLOW_ID), "rotation retains the old TEST flow as UNKNOWN");
expect(flowCategory(TEST_FLOW_ID) === "UNKNOWN", "classification is not cached across configuration changes");

console.log("PASS: flow categories — configured TEST excluded, UNKNOWN retained, stale cache reclassified on rotation");
