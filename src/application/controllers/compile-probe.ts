import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { OperatorIR } from "../../lib/ir/model.js";
import { runCompilerProbeFromContext } from "../../lib/operations/probe.js";
import type { ProbeReport } from "../../lib/operations/probe.js";
import { requireFlowId } from "./flows.js";
import { requireOperatorIR } from "./flow-write.js";

export interface CompileProbeInput {
    flowId: string;
    ir: OperatorIR;
    expectedFlowName?: string;
}

/**
 * La promesse du catalogue tenue : probe PUIS rollback dans le même appel.
 * Le compiler output est écrit sur le flow live, le read-back est comparé
 * à l'IR, puis l'état d'origine est restauré et vérifié par hash. Sans
 * expectedFlowName explicite, l'identité attendue est metadata.name de
 * l'IR (même garde que le push).
 */
export const compileProbeCommand: ApplicationCommand<CompileProbeInput, ProbeReport> = {
    id: "compile.probe",
    description: "Temporarily probe compiler output and rollback.",
    effect: "WRITE",
    help: {
        input: "{ flowId: string, ir: OperatorIR, expectedFlowName?: string } — the probe writes, verifies the read-back, then restores the original definition in the same call; expectedFlowName defaults to ir.metadata.name.",
        example: { flowId: "a96ba763-2cf7-7e31-cb44-026a8a01cb1e", ir: { version: 1, kind: "workflow", metadata: { sourceId: "my-flow", name: "224590 - Send Demande to Validation" }, nodes: [], edges: [] } },
    },
    async execute(input: CompileProbeInput): Promise<ProbeReport> {
        const flowId = requireFlowId(input?.flowId);
        const ir = requireOperatorIR(input?.ir);
        if (typeof ir.metadata?.name !== "string" || ir.metadata.name.trim() === "") {
            throw new OperatorError("FLOW_IR_INVALID", "Field 'ir.metadata.name' is required (the probe identity guard).");
        }
        const expectedFlowName = typeof input?.expectedFlowName === "string" && input.expectedFlowName.trim() !== ""
            ? input.expectedFlowName
            : ir.metadata.name;
        return runCompilerProbeFromContext({ flowId, expectedFlowName, ir });
    },
};
