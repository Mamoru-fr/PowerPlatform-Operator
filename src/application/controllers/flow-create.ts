import type { ApplicationCommand } from "../command.js";
import { compileIR } from "../../lib/compiler/build.js";
import { validateCompilableIR } from "../../lib/compiler/validate.js";
import { roundtripIR } from "../../lib/compiler/roundtrip.js";
import { explainIssues, OperatorError } from "../../lib/core/errors.js";
import { createFlow, findFlowByName, listConnectionReferences } from "../../lib/flows/repository.js";
import type { OperatorIR } from "../../lib/ir/model.js";

export interface FlowCreateInput {
    name: string;
    ir: OperatorIR;
}

export interface FlowCreateOutput {
    flowId: string;
    flowName: string;
    statecode: number;
    statuscode: number;
    clientdataBytes: number;
}

/**
 * Crée un flow cloud en brouillon depuis un IR Operator — le bout du
 * chemin « l'IA écrit l'IR, l'humain pousse ». Mêmes gates locales que
 * le push (validate + round-trip équivalent) avant le POST : un IR qui
 * ne compile pas ne touche jamais Dataverse. La relecture par nom est
 * obligatoire (le POST ne renvoie pas l'id) : sans elle, échec verrouillé.
 */
export const flowCreateCommand: ApplicationCommand<FlowCreateInput, FlowCreateOutput> = {
    id: "flow.create",
    description: "Create a new draft cloud flow from an Operator IR (write).",
    effect: "WRITE",
    help: {
        input: "{ name: string, ir: OperatorIR } — the name follows \"[solution code] - [role]\" (e.g. \"224590 - Send Demande to Validation\"); connections must be declared in ir.connections.",
        example: { name: "224590 - My flow", ir: { version: 1, kind: "workflow", metadata: { sourceId: "my-flow", name: "224590 - My flow" }, nodes: [], edges: [], connections: {} } },
    },
    async execute(input: FlowCreateInput): Promise<FlowCreateOutput> {
        // La confirmation d'écriture est la police du chef de gare
        // (application/policy.ts via options.confirmedWrite) — pas du service.
        if (typeof input.name !== "string" || input.name.trim().length === 0) {
            throw new OperatorError("FLOW_NAME_MISSING", "flow.create requires a flow name (FLOW_NAME env or IR metadata.name).");
        }

        // Gate 1 — validate (readable issues, decision D6)
        const validation = validateCompilableIR(input.ir);
        if (!validation.valid) {
            const explained = explainIssues(validation.issues.map((issue) => ({ code: issue.code, message: issue.message })));
            const lines = explained.map((issue) => `- [${issue.code}] ${issue.message}\n  → ${issue.suggestion}`);
            throw new OperatorError(validation.issues[0].code, `Local IR is not compilable:\n${lines.join("\n")}`);
        }

        // Gate 2 — local round-trip must be lossless before creating anything
        const localRoundtrip = roundtripIR(input.ir);
        if (!localRoundtrip.equivalent) {
            throw new OperatorError("UNEXPECTED_ERROR", `Local round-trip failed: ${localRoundtrip.differences.join("; ")}`);
        }

        const compiled = compileIR(input.ir);

        // Garde C1 — tout connecteur émis doit avoir une connexion déclarée :
        // un flow créé sans connexion arrive débranché (leçon Alexis).
        const declared = input.ir.connections ?? {};
        const emittedRefs = Object.keys(compiled.clientDataObject.properties.connectionReferences ?? {});
        const missing = emittedRefs.filter((referenceName) => !declared[referenceName]);
        if (missing.length > 0) {
            let available: Array<{ logicalName: string; connectorApi: string }> = [];
            try {
                available = (await listConnectionReferences()).map((row) => ({
                    logicalName: row.connectionreferencelogicalname,
                    connectorApi: row.connectorid.split("/").pop() ?? row.connectorid,
                }));
            } catch {
                available = [];
            }
            throw new OperatorError("CONNECTION_REFERENCE_MISSING", "connection references missing", {
                missing,
                available,
            });
        }

        await createFlow(input.name, compiled.clientdata);

        // Vérification obligatoire : le POST ne renvoie pas l'id.
        const verified = await findFlowByName(input.name);
        if (!verified) {
            throw new OperatorError("FLOW_CREATE_NOT_VERIFIED", `No cloud flow named '${input.name}' found after creation.`);
        }

        return {
            flowId: verified.workflowid,
            flowName: verified.name,
            statecode: verified.statecode,
            statuscode: verified.statuscode,
            clientdataBytes: compiled.clientdata.length,
        };
    },
};
