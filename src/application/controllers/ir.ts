import type { ApplicationCommand } from "../command.js";
import { validateIR } from "../../lib/ir/validator.js";
import type { OperatorIR } from "../../lib/ir/model.js";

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
