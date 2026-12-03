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
        example: { flowId: "00000000-0000-4000-8000-000000000001", ir: { version: 1, kind: "workflow", metadata: { sourceId: "my-flow", name: "123456 - Send notification" }, nodes: [], edges: [] } },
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
