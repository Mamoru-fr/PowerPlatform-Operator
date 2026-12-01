import type { ApplicationCommand } from "../command.js";
import { validateCompilableIR } from "../../lib/compiler/validate.js";
import type { OperatorIR } from "../../lib/ir/model.js";

export type CompileValidateOutput = ReturnType<typeof validateCompilableIR>;

export const compileValidateCommand: ApplicationCommand<OperatorIR, CompileValidateOutput> = {
    id: "compile.validate",
    description: "Validate compilable IR locally.",
    effect: "READ",
    async execute(ir: OperatorIR): Promise<CompileValidateOutput> {
        return validateCompilableIR(ir);
    },
};
