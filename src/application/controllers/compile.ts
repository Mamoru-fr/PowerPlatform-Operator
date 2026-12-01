import type { ApplicationCommand } from "../command.js";
import { validateCompilableIR } from "../../lib/compiler/validate.js";
import type { OperatorIR } from "../../lib/ir/model.js";

export type CompileValidateOutput = ReturnType<typeof validateCompilableIR>;

export const compileValidateCommand: ApplicationCommand<OperatorIR, CompileValidateOutput> = {
    id: "compile.validate",
    description: "Validate compilable IR locally.",
    effect: "READ",
    help: {
        input: "a full Operator IR object (version, kind, metadata, nodes[], edges[], connections?) — the same document `npm run flow:pull` writes.",
        example: { version: 1, kind: "workflow", metadata: { sourceId: "my-flow", name: "224590 - My flow" }, nodes: [], edges: [] },
    },
    async execute(ir: OperatorIR): Promise<CompileValidateOutput> {
        return validateCompilableIR(ir);
    },
};
