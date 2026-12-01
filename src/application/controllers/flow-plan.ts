import type { ApplicationCommand } from "../command.js";
import { planPushDiff } from "../../lib/flows/plan-diff.js";
import type { PushPlan } from "../../lib/flows/plan-diff.js";
import { getFlow } from "../../lib/flows/repository.js";
import { importFlowToIR } from "../../lib/ir/importer.js";
import { parseFlowId } from "../../lib/core/identifiers.js";
import type { OperatorIR } from "../../lib/ir/model.js";

export interface FlowPlanInput {
    flowId: string;
    proposedIR: OperatorIR;
}

export type FlowPlanOutput = PushPlan & { flowName: string };

/**
 * Le plan de push : le diff live vs proposé, SANS toucher au flow.
 * C'est la porte de lecture obligatoire avant tout write (leçon des
 * composes perdus : un push remplace tout le clientdata).
 */
export const flowPlanCommand: ApplicationCommand<FlowPlanInput, FlowPlanOutput> = {
    id: "flow.plan",
    description: "Diff the proposed IR against the live flow (no write).",
    effect: "READ",
    help: {
        input: "{ flowId: string (Dataverse workflow id GUID), proposedIR: OperatorIR } — the door to read BEFORE any write.",
        example: { flowId: "af183d61-9827-f111-8342-0022489a401e", proposedIR: { version: 1, kind: "workflow", metadata: { sourceId: "my-flow", name: "224590 - My flow" }, nodes: [], edges: [] } },
    },
    async execute(input: FlowPlanInput): Promise<FlowPlanOutput> {
        const flowId = parseFlowId(input.flowId);
        const live = await getFlow(flowId);
        const liveIR = importFlowToIR(live.body.workflowid, live.body.name, live.body.clientdata);
        const plan = planPushDiff(liveIR, input.proposedIR);
        return { ...plan, flowName: live.body.name };
    },
};
