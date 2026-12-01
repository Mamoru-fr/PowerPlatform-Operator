import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { OperatorIR } from "../../lib/ir/model.js";
import { runIntegrationAddProbeFromContext } from "../../lib/operations/integration/add-probe.js";
import type { IntegrationReport } from "../../lib/operations/integration/add-probe.js";
import { requireFlowId } from "./flows.js";
import { requireOperatorIR } from "./flow-write.js";

export interface IntegrationAddInput {
    flowId: string;
    /** Fixture IR portant le nœud à ajouter (objet — l'IA MCP n'a pas de disque). */
    ir: OperatorIR;
    /** Id du nœud du fixture à compiler puis ajouter (une action, pas un trigger). */
    nodeId: string;
    /** Nom de l'action existante du flow live après laquelle la nouvelle s'exécute. */
    afterAction: string;
    expectedFlowName?: string;
    parameterOverrides?: Record<string, unknown>;
    solutionId?: string;
    connectionReferenceLogicalName?: string;
}

/**
 * Une seule invocation qui ajoute l'action compilée au flow live, vérifie
 * le read-back (nœud présent, actions existantes et trigger préservés,
 * contrat et connexion branchés), puis restaure l'état d'origine —
 * vérifié par hash. La confirmation d'écriture vit dans le policy.
 */
export const integrationAddCommand: ApplicationCommand<IntegrationAddInput, IntegrationReport> = {
    id: "integration.add",
    description: "Add one compiled action to a disposable live flow, verify read-back, then restore.",
    effect: "WRITE",
    help: {
        input: "{ flowId: string, ir: OperatorIR, nodeId: string, afterAction: string, expectedFlowName?: string, parameterOverrides?: object, solutionId?: string, connectionReferenceLogicalName?: string } — the action is added after 'afterAction', read-back verified, then the original definition is restored in the same call.",
        example: { flowId: "a96ba763-2cf7-7e31-cb44-026a8a01cb1e", ir: { version: 1, kind: "workflow", metadata: { sourceId: "fixture", name: "Flow test" }, nodes: [], edges: [] }, nodeId: "list_accounts", afterAction: "Compose" },
    },
    async execute(input: IntegrationAddInput): Promise<IntegrationReport> {
        const flowId = requireFlowId(input?.flowId);
        const ir = requireOperatorIR(input?.ir);
        if (typeof input?.nodeId !== "string" || input.nodeId.trim() === "") {
            throw new OperatorError("FLOW_NODE_ID_MISSING", "Field 'nodeId' is required.");
        }
        if (typeof input?.afterAction !== "string" || input.afterAction.trim() === "") {
            throw new OperatorError("INTEGRATION_ANCHOR_MISSING", "Field 'afterAction' is required.");
        }
        const expectedFlowName = typeof input?.expectedFlowName === "string" && input.expectedFlowName.trim() !== ""
            ? input.expectedFlowName
            : (typeof ir.metadata?.name === "string" ? ir.metadata.name : undefined);
        if (!expectedFlowName) {
            throw new OperatorError("FLOW_IR_INVALID", "Field 'ir.metadata.name' is required (or provide expectedFlowName).");
        }
        return runIntegrationAddProbeFromContext({
            flowId,
            expectedFlowName,
            fixture: ir,
            nodeId: input.nodeId,
            afterAction: input.afterAction,
            parameterOverrides: input.parameterOverrides,
            solutionId: input.solutionId,
            connectionReferenceLogicalName: input.connectionReferenceLogicalName,
        });
    },
};
