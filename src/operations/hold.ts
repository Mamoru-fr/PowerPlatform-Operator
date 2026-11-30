import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "../core/config.js";
import { getRequiredEnvironmentValue, requireEnvironmentConfirmation } from "../core/environment.js";
import { OperatorError } from "../core/errors.js";
import { sha256 } from "../core/hash.js";
import { parseFlowId } from "../core/identifiers.js";
import { readJsonFile, writeJsonFile } from "../core/json.js";
import { writeDiagnosticArtifact, writeRecoveryArtifact } from "../security/artifact-policy.js";
import { getFlow, updateClientData } from "../flows/repository.js";
import { importFlowToIR } from "../ir/importer.js";
import type { OperatorIR } from "../ir/model.js";
import { createSnapshot } from "../snapshots/service.js";
import { compileIR } from "../compiler/build.js";
import { compareSemanticIR, roundtripIR } from "../compiler/roundtrip.js";
import { decideHoldHash, observeClientdata, rawClientdataDiffPaths } from "./hold-guard.js";
interface HoldRecord {
    version: 1;
    operationId: string;
    createdAt: string;
    flowId: string;
    flowName: string;
    directory: string;
    originalClientdata: string;
    originalHash: string;
    heldHash: string;
    heldEtag: string;
    status: "HELD" | "RESTORED";
    restoredAt?: string;
    originalSnapshotId?: string;
    heldSnapshotId?: string;
}
function holdRoot() {
    return resolve(config.outputDir, "compiler-holds");
}
function recordPath(operationId: string) {
    return resolve(holdRoot(), `${operationId}.json`);
}
function requireName(actual: string) {
    const expected = getRequiredEnvironmentValue("EXPECTED_FLOW_NAME");
    if (actual !== expected)
        throw new OperatorError("FLOW_IDENTITY_MISMATCH", `Expected '${expected}', got '${actual}'.`);
}
export async function holdCompilerProbe() {
    requireEnvironmentConfirmation("CONFIRM_WRITE");
    requireEnvironmentConfirmation("CONFIRM_PROBE_HOLD");
    const flowId = parseFlowId(getRequiredEnvironmentValue("FLOW_ID"));
    const ir = await readJsonFile<OperatorIR>(getRequiredEnvironmentValue("IR_FILE"));
    const roundtrip = roundtripIR(ir);
    if (!roundtrip.equivalent)
        throw new OperatorError("LOCAL_ROUNDTRIP_FAILED", roundtrip.differences.join("; "));
    const original = await getFlow(flowId);
    requireName(original.body.name);
    if (!original.etag)
        throw new OperatorError("MISSING_ETAG", "Target flow has no ETag.");
    const operationId = `compile-hold-${randomUUID()}`;
    const directory = resolve(holdRoot(), operationId);
    await mkdir(directory, { recursive: true });
    const compiled = compileIR(ir);
    const originalHash = sha256(original.body.clientdata);
    const originalSnapshot = await createSnapshot({ flowId, flowName: original.body.name, clientdata: original.body.clientdata, etag: original.etag, kind: "BEFORE_HOLD", description: `Before compiler HOLD ${operationId}`, operationId });
    await writeRecoveryArtifact(resolve(directory, "original-clientdata.json"), JSON.parse(original.body.clientdata));
    await writeDiagnosticArtifact(resolve(directory, "compiled-clientdata.json"), compiled.clientDataObject);
    await updateClientData(flowId, compiled.clientdata, original.etag);
    const held = await getFlow(flowId);
    const liveIR = importFlowToIR(held.body.workflowid, held.body.name, held.body.clientdata);
    const comparison = compareSemanticIR(ir, liveIR);
    if (!comparison.equivalent) {
        if (!held.etag)
            throw new OperatorError("CRITICAL_HOLD_FAILURE", "Live mismatch and no ETag for emergency restore.");
        await updateClientData(flowId, original.body.clientdata, held.etag);
        throw new OperatorError("LIVE_SEMANTIC_MISMATCH", comparison.differences.join("; "));
    }
    if (!held.etag)
        throw new OperatorError("MISSING_HELD_ETAG", "Held flow has no ETag.");
    const heldSnapshot = await createSnapshot({ flowId, flowName: held.body.name, clientdata: held.body.clientdata, etag: held.etag, kind: "HELD", description: `Compiler HOLD applied: ${ir.metadata.name}`, operationId, parentSnapshotId: originalSnapshot.id });
    const record: HoldRecord = { version: 1, operationId, createdAt: new Date().toISOString(), flowId, flowName: original.body.name, directory, originalClientdata: original.body.clientdata, originalHash, heldHash: sha256(held.body.clientdata), heldEtag: held.etag, status: "HELD", originalSnapshotId: originalSnapshot.id, heldSnapshotId: heldSnapshot.id };
    await writeRecoveryArtifact(recordPath(operationId), record);
    await writeRecoveryArtifact(resolve(directory, "hold-record.json"), record);
    await writeRecoveryArtifact(resolve(directory, "live-readback-clientdata.json"), JSON.parse(held.body.clientdata));
    return { operationId, flowId, flowName: record.flowName, directory, localRoundtrip: true, writeApplied: true, liveComparison: { equivalent: true, differences: [] }, status: "PASSED_AND_HELD", restoreAvailable: true, heldHash: record.heldHash, originalSnapshotId: originalSnapshot.id, heldSnapshotId: heldSnapshot.id };
}
export async function restoreCompilerHold() {
    requireEnvironmentConfirmation("CONFIRM_WRITE");
    requireEnvironmentConfirmation("CONFIRM_PROBE_RESTORE");
    const operationId = getRequiredEnvironmentValue("HOLD_OPERATION_ID");
    const record = await readJsonFile<HoldRecord>(recordPath(operationId));
    if (record.status !== "HELD")
        throw new OperatorError("HOLD_NOT_ACTIVE", `Hold '${operationId}' status is '${record.status}'.`);
    let current = await getFlow(record.flowId);
    requireName(current.body.name);
    const firstObservation = observeClientdata(current.body.clientdata, current.etag);
    let decision = decideHoldHash(record.heldHash, firstObservation);
    if (!decision.safe) {
        await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
        const second = await getFlow(record.flowId);
        requireName(second.body.name);
        decision = decideHoldHash(
            record.heldHash,
            firstObservation,
            observeClientdata(second.body.clientdata, second.etag),
        );
        current = second;
    }
    if (!decision.safe) {
        const heldClientdata = JSON.stringify(
            await readJsonFile<unknown>(resolve(record.directory, "live-readback-clientdata.json")),
        );
        const diagnostics = {
            operationId,
            expectedHash: record.heldHash,
            first: decision.first,
            second: decision.second,
            diffPaths: rawClientdataDiffPaths(heldClientdata, current.body.clientdata),
            originalSnapshotId: record.originalSnapshotId,
            heldSnapshotId: record.heldSnapshotId,
        };
        await writeDiagnosticArtifact(resolve(record.directory, "restore-refusal-diagnostics.json"), diagnostics);
        throw new OperatorError(
            "HOLD_TARGET_CHANGED",
            `Flow definition changed after HOLD. Expected ${record.heldHash}, got ${decision.second?.hash ?? decision.first.hash}.`,
            {
                ...diagnostics,
                diagnosticsFile: resolve(record.directory, "restore-refusal-diagnostics.json"),
            },
        );
    }
    if (!current.etag)
        throw new OperatorError("MISSING_RESTORE_ETAG", "Current flow has no ETag.");
    await createSnapshot({ flowId: record.flowId, flowName: current.body.name, clientdata: current.body.clientdata, etag: current.etag, kind: "BEFORE_RESTORE", description: `Before compiler HOLD restore ${operationId}`, operationId });
    await updateClientData(record.flowId, record.originalClientdata, current.etag);
    const restored = await getFlow(record.flowId);
    if (sha256(restored.body.clientdata) !== record.originalHash)
        throw new OperatorError("RESTORE_HASH_MISMATCH", "Original clientdata hash was not restored.", { recoveryPath: resolve(record.directory, "original-clientdata.json") });
    record.status = "RESTORED";
    record.restoredAt = new Date().toISOString();
    await writeRecoveryArtifact(recordPath(operationId), record);
    await writeJsonFile(resolve(record.directory, "hold-record.json"), record);
    return { operationId, flowId: record.flowId, flowName: record.flowName, status: "RESTORED_AND_VERIFIED", restoredHash: record.originalHash, directory: record.directory, restoredSnapshotId: record.originalSnapshotId };
}