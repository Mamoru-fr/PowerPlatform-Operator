import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import { getFlow, listFlows } from "../../lib/flows/repository.js";
import { parseFlow } from "../../lib/flows/model.js";
import { buildFlowContext } from "../../lib/context.js";

export function requireFlowId(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new OperatorError("FLOW_ID_MISSING", "Field 'flowId' is required.");
    }
    return value;
}

export interface FlowListOutput {
    flows: Array<{
        workflowid: string;
        name: string;
        statecode: number;
        statuscode: number;
        modifiedon: string;
    }>;
    count: number;
}

export const flowListCommand: ApplicationCommand<void, FlowListOutput> = {
    id: "flow.list",
    description: "List cloud flows.",
    effect: "READ",
    help: {
        input: "none — lists every cloud flow (category 5) of the environment, newest modified first.",
        example: {},
    },
    async execute(): Promise<FlowListOutput> {
        const flows = await listFlows();
        return { flows, count: flows.length };
    },
};

export interface FlowInspectOutput {
    id: string;
    name: string;
    etag: string | null;
    triggers: string[];
    actions: Array<{ name: string; type: string | undefined; runAfter: Record<string, unknown> }>;
}

export const flowInspectCommand: ApplicationCommand<{ flowId: string }, FlowInspectOutput> = {
    id: "flow.inspect",
    description: "Inspect one cloud flow.",
    effect: "READ",
    help: {
        input: "{ flowId: string } — an id from flow.list.",
        example: { flowId: "00000000-0000-4000-8000-000000000001" },
    },
    async execute(input): Promise<FlowInspectOutput> {
        const flowId = requireFlowId(input?.flowId);
        const flow = await getFlow(flowId);
        const root = parseFlow(flow.body.clientdata);
        return {
            id: flow.body.workflowid,
            name: flow.body.name,
            etag: flow.etag,
            triggers: Object.keys(root.properties.definition.triggers),
            actions: Object.entries(root.properties.definition.actions).map(([name, action]) => ({
                name,
                type: action.type,
                runAfter: action.runAfter ?? {},
            })),
        };
    },
};

export type FlowGraphOutput = Awaited<ReturnType<typeof buildFlowContext>>;

export const flowGraphCommand: ApplicationCommand<{ flowId: string }, FlowGraphOutput> = {
    id: "flow.graph",
    description: "Build a flow graph.",
    effect: "READ",
    help: {
        input: "{ flowId: string } — an id from flow.list; returns the graph context (summary, nodes, edges).",
        example: { flowId: "00000000-0000-4000-8000-000000000001" },
    },
    async execute(input): Promise<FlowGraphOutput> {
        const flowId = requireFlowId(input?.flowId);
        return buildFlowContext(flowId);
    },
};
