import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { getOptionalEnvironmentValue } from "../core/environment.js";
import { parseSolutionId } from "../core/identifiers.js";
import { readJsonFile, writeJsonFile, } from "../core/json.js";
import { config } from "../config.js";
import { allPages } from "../dataverse/paging.js";
import { getFlow } from "../flows/repository.js";
import { importFlowToIR } from "../ir/importer.js";
import { loadTableCatalog } from "./canonical.js";
import { buildWorkspaceGraph } from "./graph.js";
import type { FlowFragment, IndexedEdge, IndexedNode, WorkspaceIndex, } from "./model.js";
interface SolutionWorkflowComponent {
    objectid: string;
}
interface IndexCounters {
    cachedFlows: number;
    refreshedFlows: number;
}
interface IndexBuildState {
    flows: Record<string, FlowFragment>;
    errors: Array<{
        flowId: string;
        message: string;
    }>;
    counters: IndexCounters;
}
async function loadPreviousIndex(path: string): Promise<WorkspaceIndex | null> {
    try {
        return await readJsonFile<WorkspaceIndex>(path);
    }
    catch {
        return null;
    }
}
async function listSolutionFlowIds(solutionId: string): Promise<string[]> {
    const components = await allPages<SolutionWorkflowComponent>("solutioncomponents" +
        "?$select=objectid" +
        `&$filter=_solutionid_value eq ${solutionId}` +
        " and componenttype eq 29");
    return [...new Set(components
            .map((component) => component.objectid)
            .filter(Boolean))];
}
function canonicalizeNodes(nodes: ReturnType<typeof buildWorkspaceGraph>["nodes"], tableCatalog: Awaited<ReturnType<typeof loadTableCatalog>>): IndexedNode[] {
    return nodes.map((node) => {
        if (node.type === "dataverse.table" && node.name) {
            const table = tableCatalog.get(node.name.toLowerCase());
            if (table) {
                return {
                    id: node.id,
                    type: node.type,
                    name: table.logicalName,
                    canonicalId: table.canonicalId,
                    aliases: table.aliases,
                };
            }
        }
        return {
            id: node.id,
            type: node.type,
            name: node.name,
            canonicalId: node.id,
            aliases: node.name ? [node.name] : [],
        };
    });
}
function createIndexedEdges(graph: ReturnType<typeof buildWorkspaceGraph>, nodes: IndexedNode[], flowId: string, flowName: string): IndexedEdge[] {
    const canonicalIdBySourceId = new Map(nodes.map((node) => [node.id, node.canonicalId]));
    return graph.edges.map((edge) => ({
        from: canonicalIdBySourceId.get(edge.from) ?? edge.from,
        to: canonicalIdBySourceId.get(edge.to) ?? edge.to,
        kind: edge.kind,
        occurrences: 1,
        sites: [{
                flowId,
                flowName,
                nodeId: String(edge.details?.nodeId ?? ""),
                brick: String(edge.details?.brick ?? ""),
            }],
    }));
}
async function buildFlowFragment(flowId: string, tableCatalog: Awaited<ReturnType<typeof loadTableCatalog>>): Promise<FlowFragment> {
    const live = await getFlow(flowId);
    const ir = importFlowToIR(live.body.workflowid, live.body.name, live.body.clientdata);
    const graph = buildWorkspaceGraph(ir);
    const nodes = canonicalizeNodes(graph.nodes, tableCatalog);
    return {
        flowId,
        flowName: live.body.name,
        etag: live.etag ?? undefined,
        modifiedOn: live.body.modifiedon,
        nodes,
        edges: createIndexedEdges(graph, nodes, live.body.workflowid, live.body.name),
        risk: ir.risk,
    };
}
async function refreshFlows(flowIds: string[], previous: WorkspaceIndex | null, tableCatalog: Awaited<ReturnType<typeof loadTableCatalog>>): Promise<IndexBuildState> {
    const state: IndexBuildState = {
        flows: {},
        errors: [],
        counters: {
            cachedFlows: 0,
            refreshedFlows: 0,
        },
    };
    for (const flowId of flowIds) {
        try {
            const live = await getFlow(flowId);
            const cached = previous?.flows[flowId];
            if (cached &&
                live.etag &&
                cached.etag === live.etag) {
                state.flows[flowId] = cached;
                state.counters.cachedFlows++;
                continue;
            }
            state.flows[flowId] = await buildFlowFragment(flowId, tableCatalog);
            state.counters.refreshedFlows++;
        }
        catch (error) {
            state.errors.push({
                flowId,
                message: error instanceof Error
                    ? error.message
                    : String(error),
            });
        }
    }
    return state;
}
function resolveChildFlowNames(flows: Record<string, FlowFragment>): void {
    const flowNameById = new Map(Object.values(flows).map((fragment) => [
        fragment.flowId.toLowerCase(),
        fragment.flowName,
    ]));
    for (const fragment of Object.values(flows)) {
        for (const node of fragment.nodes) {
            if (node.type !== "powerautomate.flow") {
                continue;
            }
            const targetId = node.canonicalId
                .slice("powerautomate.flow:".length)
                .toLowerCase();
            const resolvedName = flowNameById.get(targetId);
            if (resolvedName) {
                node.name = resolvedName;
                node.aliases = [...new Set([
                        ...node.aliases,
                        resolvedName,
                    ])];
            }
        }
    }
}
function mergeNodes(flows: Record<string, FlowFragment>): IndexedNode[] {
    const nodeByCanonicalId = new Map<string, IndexedNode>();
    for (const fragment of Object.values(flows)) {
        for (const node of fragment.nodes) {
            const current = nodeByCanonicalId.get(node.canonicalId);
            if (!current) {
                nodeByCanonicalId.set(node.canonicalId, {
                    ...node,
                    aliases: [...node.aliases],
                });
                continue;
            }
            current.aliases = [...new Set([
                    ...current.aliases,
                    ...node.aliases,
                ])];
        }
    }
    return [...nodeByCanonicalId.values()];
}
function aggregateImpactEdges(detailedEdges: IndexedEdge[]): IndexedEdge[] {
    const edgeByKey = new Map<string, IndexedEdge>();
    for (const edge of detailedEdges) {
        const key = `${edge.from}|${edge.to}|${edge.kind}`;
        const current = edgeByKey.get(key);
        if (!current) {
            edgeByKey.set(key, {
                ...edge,
                sites: [...edge.sites],
            });
            continue;
        }
        current.occurrences += edge.occurrences;
        current.sites.push(...edge.sites);
    }
    return [...edgeByKey.values()];
}
function countBy<T>(values: T[], keySelector: (value: T) => string): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const value of values) {
        const key = keySelector(value);
        counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
}
export async function buildSolutionIndex(rawSolutionId = getOptionalEnvironmentValue("SOLUTION_ID")) {
    if (!rawSolutionId) {
        throw new Error("Missing SOLUTION_ID.");
    }
    const solutionId = parseSolutionId(rawSolutionId);
    const directory = resolve(config.outputDir, "workspace-index", solutionId);
    const outputPath = resolve(directory, "index.json");
    await mkdir(directory, { recursive: true });
    const [previous, tableCatalog, flowIds] = await Promise.all([
        loadPreviousIndex(outputPath),
        loadTableCatalog(),
        listSolutionFlowIds(solutionId),
    ]);
    const state = await refreshFlows(flowIds, previous, tableCatalog);
    resolveChildFlowNames(state.flows);
    const nodes = mergeNodes(state.flows);
    const detailedEdges = Object.values(state.flows)
        .flatMap((fragment) => fragment.edges);
    const impactEdges = aggregateImpactEdges(detailedEdges);
    const index: WorkspaceIndex = {
        version: 1,
        solutionId,
        generatedAt: new Date().toISOString(),
        nodes,
        detailedEdges,
        impactEdges,
        flows: state.flows,
        errors: state.errors,
        summary: {
            flows: Object.keys(state.flows).length,
            nodes: nodes.length,
            detailedEdges: detailedEdges.length,
            impactEdges: impactEdges.length,
            cachedFlows: state.counters.cachedFlows,
            refreshedFlows: state.counters.refreshedFlows,
            byKind: Object.fromEntries(Object.entries(countBy(detailedEdges, (edge) => edge.kind))),
            byType: countBy(nodes, (node) => node.type),
        },
    };
    await writeJsonFile(outputPath, index);
    return { outputPath, index };
}