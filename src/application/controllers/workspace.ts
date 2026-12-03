import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { ApplicationCommand } from "../command.js";
import { config } from "../../lib/core/config.js";
import { OperatorError } from "../../lib/core/errors.js";
import { parseSolutionId } from "../../lib/core/identifiers.js";
import { getFlow } from "../../lib/flows/repository.js";
import { importFlowToIR } from "../../lib/ir/importer.js";
import { buildWorkspaceGraph } from "../../lib/workspace/graph.js";
import { buildSolutionIndex } from "../../lib/workspace/indexer.js";
import { inspectImpact } from "../../lib/workspace/impact.js";
import type { WorkspaceIndex } from "../../lib/workspace/model.js";
import { requireFlowId } from "./flows.js";

function requireSolutionId(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new OperatorError("SOLUTION_ID_MISSING", "Field 'solutionId' is required.");
    }
    return value;
}

/** Le GUID solution est normalisé avant tout usage de chemin ou requête. */
function normalizedSolutionId(value: unknown): string {
    const solutionId = requireSolutionId(value);
    try {
        return parseSolutionId(solutionId);
    } catch {
        throw new OperatorError("SOLUTION_ID_INVALID", `Field 'solutionId' is not a valid GUID: '${String(solutionId)}'.`);
    }
}

export type WorkspaceGraphOutput = ReturnType<typeof buildWorkspaceGraph>;

export const workspaceGraphCommand: ApplicationCommand<{ flowId: string }, WorkspaceGraphOutput> = {
    id: "workspace.graph",
    description: "Build a workspace graph.",
    effect: "READ",
    help: {
        input: "{ flowId: string } — imports the live flow to Operator IR and returns its resource-effect workspace graph.",
        example: { flowId: "00000000-0000-4000-8000-000000000001" },
    },
    async execute(input): Promise<WorkspaceGraphOutput> {
        const flowId = requireFlowId(input?.flowId);
        const flow = await getFlow(flowId);
        const ir = importFlowToIR(flow.body.workflowid, flow.body.name, flow.body.clientdata);
        return buildWorkspaceGraph(ir);
    },
};

export interface WorkspaceIndexOutput {
    outputPath: string;
    summary: Awaited<ReturnType<typeof buildSolutionIndex>>["index"]["summary"];
    errors: Awaited<ReturnType<typeof buildSolutionIndex>>["index"]["errors"];
}

export const workspaceIndexCommand: ApplicationCommand<{ solutionId: string }, WorkspaceIndexOutput> = {
    id: "workspace.index",
    description: "Build or refresh a solution workspace index.",
    effect: "READ",
    help: {
        input: "{ solutionId: string } — rebuilds (etag-first cache) the workspace index of the solution's flows and writes it under the output directory.",
        example: { solutionId: "00000000-0000-4000-8000-000000000007" },
    },
    async execute(input): Promise<WorkspaceIndexOutput> {
        normalizedSolutionId(input?.solutionId);
        const { outputPath, index } = await buildSolutionIndex(requireSolutionId(input?.solutionId));
        return { outputPath, summary: index.summary, errors: index.errors };
    },
};

export interface ImpactInspectInput {
    solutionId: string;
    query: string;
    type?: string;
    includeTestFlows?: boolean;
}

export type ImpactInspectOutput = ReturnType<typeof inspectImpact>;

export const impactInspectCommand: ApplicationCommand<ImpactInspectInput, ImpactInspectOutput> = {
    id: "impact.inspect",
    description: "Inspect inverse resource impact.",
    effect: "READ",
    help: {
        input: "{ solutionId: string, query: string, type?: string, includeTestFlows?: boolean } — reads the index built by workspace.index; query matches a node id, canonicalId, name or alias; TEST-flow sites are excluded unless includeTestFlows is true.",
        example: { solutionId: "00000000-0000-4000-8000-000000000007", query: "demo_request" },
    },
    async execute(input: ImpactInspectInput): Promise<ImpactInspectOutput> {
        const solutionId = normalizedSolutionId(input?.solutionId);
        if (typeof input?.query !== "string" || input.query.trim() === "") {
            throw new OperatorError("IMPACT_QUERY_MISSING", "Field 'query' is required.");
        }
        const indexPath = resolve(config.outputDir, "workspace-index", solutionId, "index.json");
        let raw: string;
        try {
            raw = await readFile(indexPath, "utf8");
        } catch {
            throw new OperatorError("WORKSPACE_INDEX_NOT_FOUND", `No workspace index at '${indexPath}'.`);
        }
        const index = JSON.parse(raw) as WorkspaceIndex;
        return inspectImpact(index, input.query, input.type, { includeTestFlows: input.includeTestFlows });
    },
};
