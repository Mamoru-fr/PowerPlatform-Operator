import type { ApplicationCommand } from "../command.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { OperatorIR } from "../../lib/ir/model.js";
import { applyFlowIR, rollbackFlowPush } from "../../lib/flows/code-first.js";
import type { PushResult } from "../../lib/flows/code-first.js";
import { requireFlowId } from "./flows.js";

/**
 * Vérifie qu'une entrée est bien un objet IR Operator (forme minimale :
 * nodes est un tableau) — l'IA MCP n'a pas de disque, l'IR arrive en objet.
 */
export function requireOperatorIR(value: unknown): OperatorIR {
    if (value === undefined || value === null) {
        throw new OperatorError("FLOW_IR_MISSING", "Field 'ir' is required.");
    }
    if (typeof value !== "object" || !Array.isArray((value as { nodes?: unknown }).nodes)) {
        throw new OperatorError("FLOW_IR_INVALID", "Field 'ir' must be an Operator IR object.");
    }
    return value as OperatorIR;
}

export interface FlowApplyInput {
    flowId: string;
    ir: OperatorIR;
}

/**
 * Le point d'arrivée du chemin « l'IA écrit l'IR, l'humain confirme » :
 * le diff se prédit avec flow.plan, l'application se confirme ici. La
 * confirmation d'écriture vit dans le policy (options.confirmedWrite),
 * jamais dans le contrôleur. Le service garde ses gates locales
 * (validate + round-trip) et son rollback automatique en cas d'échec.
 */
export const flowApplyCommand: ApplicationCommand<FlowApplyInput, PushResult> = {
    id: "flow.apply",
    description: "Apply a planned flow mutation.",
    effect: "WRITE",
    help: {
        input: "{ flowId: string, ir: OperatorIR } — run flow.plan first to read the diff; ir.metadata.name must match the live flow name.",
        example: { flowId: "a96ba763-2cf7-7e31-cb44-026a8a01cb1e", ir: { version: 1, kind: "workflow", metadata: { sourceId: "my-flow", name: "224590 - Send Demande to Validation" }, nodes: [], edges: [] } },
    },
    async execute(input: FlowApplyInput): Promise<PushResult> {
        const flowId = requireFlowId(input?.flowId);
        const ir = requireOperatorIR(input?.ir);
        return applyFlowIR(flowId, ir);
    },
};

export interface FlowRollbackInput {
    flowId: string;
}

/**
 * Annule le push le plus récent du flow (enregistrement écrit par
 * flow.apply / flow:push) et vérifie le hash de l'état restauré.
 */
export const flowRollbackCommand: ApplicationCommand<FlowRollbackInput, PushResult> = {
    id: "flow.rollback",
    description: "Rollback an applied flow mutation.",
    effect: "WRITE",
    help: {
        input: "{ flowId: string } — undoes the most recent flow.apply (or flow:push) of this flow, hash-verified.",
        example: { flowId: "a96ba763-2cf7-7e31-cb44-026a8a01cb1e" },
    },
    async execute(input: FlowRollbackInput): Promise<PushResult> {
        const flowId = requireFlowId(input?.flowId);
        return rollbackFlowPush(flowId);
    },
};
