import { getOptionalEnvironmentValue } from "../core/environment.js";
import { parseSolutionId } from "../core/identifiers.js";
import { allPages } from "../dataverse/paging.js";
import { getFlow } from "../flows/repository.js";
import { importFlowToIR } from "../ir/importer.js";
import type { OperatorIR } from "../ir/model.js";

/**
 * A5 — "Odyssée réel" live regression (epic #11, v2.4.5).
 *
 * Re-imports EVERY flow of the pilot solution straight from the live
 * environment and proves the compiler bricks hold on real data:
 *   - all flows import without error (46/46 baseline, cartographie §6.1);
 *   - no `Response` action is opaque anymore (A3);
 *   - no `Workflow` action is opaque anymore (A4).
 * Live read-only: one authentication per execution (D7), no write.
 */

interface SolutionWorkflowComponent {
    objectid: string;
}

function assert(condition: unknown, message: string): void {
    if (!condition) {
        throw new Error(`FAIL: ${message}`);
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
    const solutionId = parseSolutionId(getOptionalEnvironmentValue("SOLUTION_ID") ?? "c648c73b-fa1d-f111-8341-6045bdde7f5d");
    const components = await allPages<SolutionWorkflowComponent>("solutioncomponents" +
        "?$select=objectid" +
        `&$filter=_solutionid_value eq ${solutionId}` +
        " and componenttype eq 29");
    const flowIds = [...new Set(components.map((c) => c.objectid).filter(Boolean))];
    assert(flowIds.length === 46, `solution pilot must contain exactly 46 flows (baseline README), found ${flowIds.length}`);

    // bounded parallelism — 46 full fetches in batches of 8
    const totals = { nodes: 0, opaque: 0, byType: {} as Record<string, number>, errors: [] as string[] };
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
            catch (error) {
                totals.errors.push(`${flowId}: ${error instanceof Error ? error.message : String(error)}`);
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
    console.log("Opaque by type:", JSON.stringify(totals.byType, null, 2));

    assert(totals.errors.length === 0, `every flow must import without error, got ${totals.errors.length}: ${totals.errors.join(" | ")}`);
    assert(totals.byType["Response"] === undefined, `no opaque Response may remain (A3), found ${totals.byType["Response"] ?? 0}`);
    assert(totals.byType["Workflow"] === undefined, `no opaque Workflow may remain (A4), found ${totals.byType["Workflow"] ?? 0}`);
    // strict remaining-opacity baseline, measured live 2026-11-29 (A5):
    // exactly the two bricks still on the roadmap — Recurrence (A7) and the
    // legacy Expression (A6). Any new opaque type = regression.
    assert(totals.opaque === 4, `exactly 4 opaque nodes remain (3 Recurrence + 1 Expression), found ${totals.opaque}`);
    assert(totals.byType["Recurrence"] === 3, `exactly 3 opaque Recurrence (A7 target), found ${totals.byType["Recurrence"] ?? 0}`);
    assert(totals.byType["Expression"] === 1, `exactly 1 opaque Expression (A6 target), found ${totals.byType["Expression"] ?? 0}`);
    assert(Object.keys(totals.byType).length === 2, `no OTHER opaque type may appear, found: ${Object.keys(totals.byType).join(", ")}`);

    console.log("PASS: Odyssée real — 46/46 flows import live, 0 Response opaque, 0 Workflow opaque, 4 opaques restants = exactement A7 (Recurrence ×3) + A6 (Expression ×1)");
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
