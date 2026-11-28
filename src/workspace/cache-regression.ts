import { getFetchStats, resetFetchStats } from "../flows/repository.js";
import { buildSolutionIndex } from "./indexer.js";

/**
 * Workspace cache regression — etag-first design (decision Alexis):
 *
 *   1. list all flows of the solution (detect additions/removals);
 *   2. for each flow, fetch ONLY its metadata/etag (no clientdata);
 *   3. etag match -> reuse the cached fragment (no heavy fetch);
 *   4. etag changed or new flow -> fetch the full clientdata and rebuild.
 *
 * The invariant under test: on a warm run, the number of HEAVY fetches
 * (clientdata downloads) must equal the number of refreshed flows — a cached
 * flow must never cost a heavy fetch, whatever the environment does.
 */
function expect(value: boolean, message: string): void {
    if (!value) {
        throw new Error(message);
    }
}

resetFetchStats();
const first = await buildSolutionIndex();
const firstStats = { ...getFetchStats() };
const firstSummary = first.index.summary;

resetFetchStats();
const second = await buildSolutionIndex();
const secondStats = { ...getFetchStats() };
const secondSummary = second.index.summary;

// Run 1: every flow is either cached or refreshed with exactly one heavy fetch.
expect(firstSummary.flows === firstSummary.cachedFlows + firstSummary.refreshedFlows,
    `Run 1: flows (${firstSummary.flows}) must equal cached (${firstSummary.cachedFlows}) + refreshed (${firstSummary.refreshedFlows}).`);
expect(firstStats.full === firstSummary.refreshedFlows,
    `Run 1: heavy fetches (${firstStats.full}) must equal refreshed flows (${firstSummary.refreshedFlows}).`);
expect(firstStats.meta === firstSummary.flows,
    `Run 1: exactly one metadata fetch per flow expected (${firstStats.meta} for ${firstSummary.flows} flows).`);

// Run 2 (warm): the invariant that proves etag-first caching.
expect(secondStats.full === secondSummary.refreshedFlows,
    `Run 2: heavy fetches (${secondStats.full}) must equal refreshed flows (${secondSummary.refreshedFlows}) — a cached flow must never cost a clientdata download.`);
expect(secondStats.meta === secondSummary.flows,
    `Run 2: exactly one metadata fetch per flow expected (${secondStats.meta} for ${secondSummary.flows} flows).`);
expect(secondSummary.flows === secondSummary.cachedFlows + secondSummary.refreshedFlows,
    `Run 2: flows must equal cached + refreshed.`);
expect(secondSummary.nodes === firstSummary.nodes,
    `Run 2: warm rebuild must produce the same node count (${secondSummary.nodes} vs ${firstSummary.nodes}).`);
expect(secondSummary.detailedEdges === firstSummary.detailedEdges,
    "Run 2: warm rebuild must produce the same detailed edge count.");

console.log(
    `PASS: workspace etag-first cache — run 1: ${firstSummary.cachedFlows} cached / ${firstSummary.refreshedFlows} refreshed (${firstStats.full} heavy, ${firstStats.meta} meta) ; ` +
    `run 2: ${secondSummary.cachedFlows} cached / ${secondSummary.refreshedFlows} refreshed (${secondStats.full} heavy, ${secondStats.meta} meta)`
);
