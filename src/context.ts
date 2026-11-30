import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "./core/config.js";
import { getFlow } from "./flows/repository.js";
import { buildFlowGraph } from "./flows/graph.js";
import { exploreSolution } from "./solution-explorer.js";
export async function buildFlowContext(flowId: string) {
    const f = await getFlow(flowId);
    const graph = buildFlowGraph(f.body.clientdata);
    return { contextVersion: 1, resource: { type: "flow", id: f.body.workflowid, name: f.body.name, etag: f.etag, modifiedOn: f.body.modifiedon }, summary: graph.stats, graph };
}
export async function saveFlowContext(flowId: string) {
    const c = await buildFlowContext(flowId);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const dir = resolve(config.outputDir, "contexts", `flow_${flowId}_${stamp}`);
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, "context.json"), JSON.stringify(c, null, 2));
    return { dir, context: c };
}
export async function saveSolutionContext(solutionId: string) {
    const explored = await exploreSolution(solutionId);
    const context = { contextVersion: 1, scope: { type: "solution", id: solutionId }, generatedAt: new Date().toISOString(), summary: explored.summary, sourceDirectory: explored.dir };
    const dir = resolve(config.outputDir, "contexts", `solution_${solutionId}_${new Date().toISOString().replace(/[:.]/g, "-")}`);
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, "context.json"), JSON.stringify(context, null, 2));
    return { dir, context };
}