import type { ApplicationCommand } from "../command.js";
import { validateIR } from "../../lib/ir/validator.js";
import { importFlowToIR } from "../../lib/ir/importer.js";
import { getFlow } from "../../lib/flows/repository.js";
import type { OperatorIR } from "../../lib/ir/model.js";
import { requireFlowId } from "./flows.js";

export type IRValidateOutput = ReturnType<typeof validateIR>;

export const irValidateCommand: ApplicationCommand<OperatorIR, IRValidateOutput> = {
    id: "ir.validate",
    description: "Validate one Operator IR locally.",
    effect: "READ",
    help: {
        input: "a full Operator IR object (version, kind, metadata, nodes[], edges[], connections?).",
        example: { version: 1, kind: "workflow", metadata: { sourceId: "my-flow", name: "224590 - My flow" }, nodes: [], edges: [] },
    },
    async execute(ir: OperatorIR): Promise<IRValidateOutput> {
        return validateIR(ir);
    },
};

export interface IRImportOutput {
    ir: OperatorIR;
    validation: IRValidateOutput;
}

export const irImportCommand: ApplicationCommand<{ flowId: string }, IRImportOutput> = {
    id: "ir.import",
    description: "Import a workflow to Operator IR.",
    effect: "READ",
    help: {
        input: "{ flowId: string } — reads the live flow and returns its Operator IR plus the local validation report.",
        example: { flowId: "a96ba763-2cf7-7e31-cb44-026a8a01cb1e" },
    },
    async execute(input): Promise<IRImportOutput> {
        const flowId = requireFlowId(input?.flowId);
        const flow = await getFlow(flowId);
        const ir = importFlowToIR(flow.body.workflowid, flow.body.name, flow.body.clientdata);
        return { ir, validation: validateIR(ir) };
    },
};
