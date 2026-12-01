import type { ApplicationCommand } from "../command.js";
import { validateCompilableIR } from "../../lib/compiler/validate.js";
import { compileIR } from "../../lib/compiler/build.js";
import { roundtripIR } from "../../lib/compiler/roundtrip.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { OperatorIR } from "../../lib/ir/model.js";
import type { CompileArtifact } from "../../lib/compiler/model.js";

export type CompileValidateOutput = ReturnType<typeof validateCompilableIR>;
export type CompileRoundtripOutput = ReturnType<typeof roundtripIR>;

/**
 * D6 — compileIR refuse un IR non compilable par une Error brute ; elle
 * devient l'OperatorError cataloguée COMPILE_NOT_COMPILABLE pour que
 * operator_run réponde code + message + suggestion.
 */
function requireCompilable<T>(build: () => T): T {
    try {
        return build();
    } catch (error) {
        if (error instanceof Error &&
            (error.message.startsWith("IR is not compilable") || error.message === "Supported trigger not found after validation.")) {
            throw new OperatorError("COMPILE_NOT_COMPILABLE", error.message);
        }
        throw error;
    }
}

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

export const compileBuildCommand: ApplicationCommand<OperatorIR, CompileArtifact> = {
    id: "compile.build",
    description: "Compile IR to local Power Automate artifacts.",
    effect: "READ",
    help: {
        input: "a full, compilable Operator IR object — returns the clientdata, the definition and the compile report without touching Dataverse.",
        example: { version: 1, kind: "workflow", metadata: { sourceId: "my-flow", name: "224590 - My flow" }, nodes: [{ id: "trigger", brick: "core.manualTrigger", label: "Manual", support: "native", risk: "LOW", config: {} }], edges: [] },
    },
    async execute(ir: OperatorIR): Promise<CompileArtifact> {
        return requireCompilable(() => compileIR(ir));
    },
};

export const compileRoundtripCommand: ApplicationCommand<OperatorIR, CompileRoundtripOutput> = {
    id: "compile.roundtrip",
    description: "Run local semantic compiler round-trip.",
    effect: "READ",
    help: {
        input: "a full, compilable Operator IR object — compiles it, reimports the result and compares both semantics (equivalent flag + differences).",
        example: { version: 1, kind: "workflow", metadata: { sourceId: "my-flow", name: "224590 - My flow" }, nodes: [{ id: "trigger", brick: "core.manualTrigger", label: "Manual", support: "native", risk: "LOW", config: {} }], edges: [] },
    },
    async execute(ir: OperatorIR): Promise<CompileRoundtripOutput> {
        return requireCompilable(() => roundtripIR(ir));
    },
};
