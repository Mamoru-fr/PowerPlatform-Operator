import { randomUUID } from "node:crypto";
import { OperatorError } from "../core/errors.js";
import { sha256 } from "../core/hash.js";
import { parseFlowId } from "../core/identifiers.js";
import { assertPatchApplied, planUpdateActionInput, type SemanticPatch, } from "../flows/patcher.js";
import { getFlow, updateClientData } from "../flows/repository.js";
import { classify } from "../safety/risk.js";
import { loadOperation, saveOperation, type Operation } from "./store.js";
function requireEtag(etag: string | null, message: string): string {
    if (!etag) {
        throw new OperatorError("MISSING_ETAG", message);
    }
    return etag;
}
function assertClientDataHash(clientdata: string, expectedHash: string, code: string, message: string): void {
    if (sha256(clientdata) !== expectedHash) {
        throw new OperatorError(code, message);
    }
}
export async function plan(rawFlowId: string, actionName: string, newValue: string): Promise<Operation> {
    const flowId = parseFlowId(rawFlowId);
    const current = await getFlow(flowId);
    const planned = planUpdateActionInput(current.body.clientdata, actionName, newValue);
    const operation: Operation = {
        id: `op-${randomUUID()}`,
        createdAt: new Date().toISOString(),
        flowId,
        flowName: current.body.name,
        originalEtag: requireEtag(current.etag, "Missing ETag."),
        originalHash: sha256(current.body.clientdata),
        patchedHash: sha256(planned.clientdata),
        risk: classify(planned.patch),
        patch: planned.patch,
        originalClientdata: current.body.clientdata,
        patchedClientdata: planned.clientdata,
        status: "PLANNED",
    };
    await saveOperation(operation);
    return operation;
}
export async function applyOperation(id: string): Promise<Operation> {
    const operation = await loadOperation(id);
    if (operation.status !== "PLANNED") {
        throw new OperatorError("INVALID_OPERATION_STATUS", `Operation status is ${operation.status}.`);
    }
    const current = await getFlow(operation.flowId);
    assertClientDataHash(current.body.clientdata, operation.originalHash, "FLOW_CHANGED_SINCE_PLAN", "Flow changed since planning. Apply aborted.");
    await updateClientData(operation.flowId, operation.patchedClientdata, requireEtag(current.etag, "Missing current ETag."));
    const verified = await getFlow(operation.flowId);
    assertClientDataHash(verified.body.clientdata, operation.patchedHash, "PATCH_HASH_MISMATCH", "Patched hash mismatch.");
    assertPatchApplied(verified.body.clientdata, operation.patch as SemanticPatch);
    operation.status = "APPLIED";
    await saveOperation(operation);
    return operation;
}
export async function rollbackOperation(id: string): Promise<Operation> {
    const operation = await loadOperation(id);
    if (operation.status !== "APPLIED") {
        throw new OperatorError("INVALID_OPERATION_STATUS", `Operation status is ${operation.status}.`);
    }
    const current = await getFlow(operation.flowId);
    assertClientDataHash(current.body.clientdata, operation.patchedHash, "FLOW_CHANGED_AFTER_APPLY", "Flow changed after apply. Automatic rollback aborted.");
    await updateClientData(operation.flowId, operation.originalClientdata, requireEtag(current.etag, "Missing current ETag."));
    const verified = await getFlow(operation.flowId);
    assertClientDataHash(verified.body.clientdata, operation.originalHash, "ROLLBACK_HASH_MISMATCH", "Rollback hash mismatch.");
    operation.status = "ROLLED_BACK";
    await saveOperation(operation);
    return operation;
}