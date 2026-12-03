import { getOptionalEnvironmentValue } from "../core/environment.js";
import { isGuid, parseSolutionId } from "../core/identifiers.js";
import { allPages } from "../dataverse/paging.js";
import { getFlow } from "../flows/repository.js";
import { importFlowToIR } from "../ir/importer.js";
import type { OperatorIR } from "../ir/model.js";

/**
 * A5 — live solution regression (epic #11, v2.4.5).
 *
 * Re-imports EVERY flow of the pilot solution straight from the live
 * environment and proves the compiler bricks hold on real data:
 *   - at least 46 flows (historical minimum, cartographie §6.1);
 *   - all flows import without error, including additional flows;
 *   - no `Response` action is opaque anymore (A3);
 *   - no `Workflow` action is opaque anymore (A4).
 * Live read-only: one authentication per execution (D7), no write.
 */

interface SolutionWorkflowComponent {
    objectid: string;
}

class RegressionAssertionError extends Error {}

function assert(condition: unknown, message: string): asserts condition {
    if (!condition) {
        throw new RegressionAssertionError(`FAIL: ${message}`);
    }
}

function opaqueCounts(ir: OperatorIR): { total: number; byType: Record<string, number> } {
    const byType: Record<string, number> = {};
    let total = 0;
    for (const node of ir.nodes) {
        if (node.support === "opaque") {
            total += 1;
            const type = String(node.config.powerAutomateType ?? "unknown");
            byType[type] = (byType[type] ?? 0) + 1;
        }
    }
    return { total, byType };
}

async function main(): Promise<void> {
    const rawSolutionId = getOptionalEnvironmentValue("SOLUTION_ID");
    assert(rawSolutionId, "Missing SOLUTION_ID.");
    assert(isGuid(rawSolutionId), "Invalid SOLUTION_ID.");
    const solutionId = parseSolutionId(rawSolutionId);
    const components = await allPages<SolutionWorkflowComponent>("solutioncomponents" +
        "?$select=objectid" +
        `&$filter=_solutionid_value eq ${solutionId}` +
        " and componenttype eq 29");
    const flowIds = [...new Set(components.map((c) => c.objectid).filter(Boolean))];
    assert(flowIds.length >= 46, `solution pilot must contain at least 46 flows (historical baseline), found ${flowIds.length}`);

    // bounded parallelism — all flows fetched in batches of 8
    const totals = { nodes: 0, opaque: 0, byType: {} as Record<string, number>, errors: 0 };
    let imported = 0;
    const batchSize = 8;
    for (let i = 0; i < flowIds.length; i += batchSize) {
        const batch = flowIds.slice(i, i + batchSize);
        const results = await Promise.all(batch.map(async (flowId) => {
            try {
                const flow = await getFlow(flowId);
                const ir = importFlowToIR(flow.body.workflowid, flow.body.name, flow.body.clientdata);
                return ir;
            }
            catch {
                totals.errors += 1;
                return null;
            }
        }));
        for (const ir of results) {
            if (!ir) continue;
            imported += 1;
            totals.nodes += ir.nodes.length;
            const opaques = opaqueCounts(ir);
            totals.opaque += opaques.total;
            for (const [type, count] of Object.entries(opaques.byType)) {
                totals.byType[type] = (totals.byType[type] ?? 0) + count;
            }
        }
    }

    console.log(`Flows imported: ${imported}/${flowIds.length}`);
    console.log(`Total IR nodes: ${totals.nodes}`);
    console.log(`Opaque nodes: ${totals.opaque}`);
    console.log(`Opaque types: ${Object.keys(totals.byType).length} (names suppressed for confidentiality)`);

    assert(totals.errors === 0, `every flow must import without error, got ${totals.errors} (details suppressed for confidentiality)`);
    assert(totals.byType["Response"] === undefined, `no opaque Response may remain (A3), found ${totals.byType["Response"] ?? 0}`);
    assert(totals.byType["Workflow"] === undefined, `no opaque Workflow may remain (A4), found ${totals.byType["Workflow"] ?? 0}`);
    // strict remaining-opacity baseline, updated live at A6 (D8, 2026-11-29):
    // EVERY real action type of the pilot solution is now recognized — the
    // legacy Expression is surfaced as a readable legacy node, never opaque.
    // 100 % coverage of the real solution. Any opaque node = regression.
    assert(totals.opaque === 0, `no opaque node may remain (100 % coverage, D8), found ${totals.opaque}`);
    assert(Object.keys(totals.byType).length === 0, `no opaque type may appear, found: ${Object.keys(totals.byType).join(", ")}`);

    console.log(`PASS: Live solution — ${imported}/${flowIds.length} flows import live, 0 opaque : 100 % of real types covered (D8)`);
}

main().catch((error) => {
    console.error(error instanceof RegressionAssertionError
        ? error.message
        : "FAIL: live solution regression failed (details suppressed for confidentiality).");
    process.exitCode = 1;
});
