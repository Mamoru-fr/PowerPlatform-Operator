import type { ApplicationCommand } from "../command.js";
import { validateIR } from "../../ir/validator.js";
import type { OperatorIR } from "../../ir/model.js";

export type IRValidateOutput = ReturnType<typeof validateIR>;

export const irValidateCommand: ApplicationCommand<OperatorIR, IRValidateOutput> = {
    id: "ir.validate",
    description: "Validate one Operator IR locally.",
    effect: "READ",
    async execute(ir: OperatorIR): Promise<IRValidateOutput> {
        return validateIR(ir);
    },
};
