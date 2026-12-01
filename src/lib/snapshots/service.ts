import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { OperatorError } from "../core/errors.js";
import { sha256 } from "../core/hash.js";
import { getFlow, updateClientData } from "../flows/repository.js";
import { unwrapArtifact } from "../security/artifact-policy.js";
import { compareRawSnapshotData, compareSnapshotData, summarizeClientdata } from "./diff.js";
import { listSnapshotManifests, loadSnapshotClientdata, loadSnapshotManifest, saveSnapshotClientdata, saveSnapshotManifest, snapshotDirectory, } from "./repository.js";
import type { SnapshotDiff, SnapshotKind, SnapshotManifest } from "./model.js";
import { deriveClientdata, type SnapshotDerivationPreset } from "./derive.js";
async function operatorVersion(): Promise<string> {
    const packageJson = JSON.parse(await readFile(resolve(process.cwd(), "package.json"), "utf8")) as {
        version?: string;
    };
    return packageJson.version ?? "unknown";
}
function stamp(): string {
    return new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
}
export async function createSnapshot(input: {
    flowId: string;
    kind: SnapshotKind;
    description: string;
    operationId?: string;
    parentSnapshotId?: string;
    clientdata?: string;
    flowName?: string;
    etag?: string;
}): Promise<SnapshotManifest> {
    const live = input.clientdata && input.flowName
        ? null
        : await getFlow(input.flowId);
    const flowName = input.flowName ?? live!.body.name;
    const clientdata = input.clientdata ?? live!.body.clientdata;
    const etag = input.etag ?? live?.etag ?? undefined;
    const id = `snapshot-${stamp()}-${randomUUID().slice(0, 8)}`;
    const manifest: SnapshotManifest = {
        version: 1,
        id,
        createdAt: new Date().toISOString(),
        flowId: input.flowId,
        flowName,
        kind: input.kind,
        description: input.description,
        operatorVersion: await operatorVersion(),
        etag,
        hash: sha256(clientdata),
        clientdataFile: "clientdata.json",
        parentSnapshotId: input.parentSnapshotId,
        operationId: input.operationId,
        summary: summarizeClientdata(input.flowId, flowName, clientdata),
    };
    await saveSnapshotClientdata(id, clientdata);
    await saveSnapshotManifest(manifest);
    return manifest;
}

export async function importSnapshot(input: {
    flowId: string;
    file: string;
    kind: SnapshotKind;
    description: string;
    operationId?: string;
}): Promise<SnapshotManifest> {
    const fileContent = await readFile(resolve(input.file), "utf8");

    let parsed: unknown;
    try {
        // Le magasin enveloppe ses artefacts (RECOVERY) ; un export du designer Power Automate reste brut.
        // unwrapArtifact rend les deux interopérables : réimporter le propre export du magasin doit marcher.
        parsed = unwrapArtifact(JSON.parse(fileContent));
    }
    catch (error) {
        throw new OperatorError(
            "SNAPSHOT_IMPORT_INVALID_JSON",
            `Snapshot import file '${input.file}' is not valid JSON.`,
            { cause: error instanceof Error ? error.message : String(error) },
        );
    }

    const clientdata = JSON.stringify(parsed);
    const live = await getFlow(input.flowId);

    try {
        summarizeClientdata(input.flowId, live.body.name, clientdata);
    }
    catch (error) {
        throw new OperatorError(
            "SNAPSHOT_IMPORT_INVALID_CLIENTDATA",
            `Snapshot import file '${input.file}' is not valid Power Automate clientdata.`,
            { cause: error instanceof Error ? error.message : String(error) },
        );
    }

    return createSnapshot({
        flowId: input.flowId,
        flowName: live.body.name,
        clientdata,
        kind: input.kind,
        description: input.description,
        operationId: input.operationId,
    });
}

export async function deriveSnapshot(input: {
    sourceSnapshotId: string;
    preset: SnapshotDerivationPreset;
    description?: string;
}): Promise<SnapshotManifest> {
    const source = await loadSnapshotManifest(input.sourceSnapshotId);
    const sourceClientdata = await loadSnapshotClientdata(input.sourceSnapshotId);
    const derivedClientdata = deriveClientdata(
        sourceClientdata,
        input.preset,
    );

    return createSnapshot({
        flowId: source.flowId,
        flowName: source.flowName,
        clientdata: derivedClientdata,
        kind: "MANUAL",
        description: input.description ??
            `Derived from ${source.id} with preset ${input.preset}`,
        parentSnapshotId: source.id,
        operationId: source.operationId,
    });
}

export async function listSnapshots(flowId?: string): Promise<SnapshotManifest[]> {
    const manifests = await listSnapshotManifests();
    return flowId ? manifests.filter((item) => item.flowId.toLowerCase() === flowId.toLowerCase()) : manifests;
}
export async function inspectSnapshot(id: string) {
    return {
        manifest: await loadSnapshotManifest(id),
        directory: snapshotDirectory(id),
    };
}
export async function diffSnapshots(fromId: string, toId: string): Promise<SnapshotDiff> {
    const [from, to, fromClientdata, toClientdata] = await Promise.all([
        loadSnapshotManifest(fromId),
        loadSnapshotManifest(toId),
        loadSnapshotClientdata(fromId),
        loadSnapshotClientdata(toId),
    ]);
    if (from.flowId.toLowerCase() !== to.flowId.toLowerCase()) {
        throw new OperatorError("SNAPSHOT_FLOW_MISMATCH", "Snapshots belong to different flows.");
    }
    return compareSnapshotData(from, fromClientdata, to, toClientdata);
}
export async function diffRawSnapshots(fromId: string, toId: string) {
    const [from, to, fromClientdata, toClientdata] = await Promise.all([
        loadSnapshotManifest(fromId),
        loadSnapshotManifest(toId),
        loadSnapshotClientdata(fromId),
        loadSnapshotClientdata(toId),
    ]);

    if (from.flowId.toLowerCase() !== to.flowId.toLowerCase()) {
        throw new OperatorError(
            "SNAPSHOT_FLOW_MISMATCH",
            "Snapshots belong to different flows.",
        );
    }

    return compareRawSnapshotData(
        from,
        fromClientdata,
        to,
        toClientdata,
    );
}

export async function restoreSnapshot(id: string): Promise<{
    restored: SnapshotManifest;
    safetySnapshot: SnapshotManifest;
    verified: boolean;
}> {
    const target = await loadSnapshotManifest(id);
    const targetClientdata = await loadSnapshotClientdata(id);
    const current = await getFlow(target.flowId);
    if (current.body.name !== target.flowName) {
        throw new OperatorError("FLOW_IDENTITY_MISMATCH", `Snapshot is for '${target.flowName}', current flow is '${current.body.name}'.`);
    }
    if (!current.etag)
        throw new OperatorError("MISSING_ETAG", "Current flow has no ETag.");
    const safetySnapshot = await createSnapshot({
        flowId: target.flowId,
        flowName: current.body.name,
        clientdata: current.body.clientdata,
        etag: current.etag,
        kind: "BEFORE_RESTORE",
        description: `Automatic safety snapshot before restoring ${target.id}`,
        parentSnapshotId: target.id,
    });
    await updateClientData(target.flowId, targetClientdata, current.etag);
    const verified = await getFlow(target.flowId);
    if (sha256(verified.body.clientdata) !== target.hash) {
        throw new OperatorError("SNAPSHOT_RESTORE_HASH_MISMATCH", "Restored clientdata hash does not match the selected snapshot.", {
            safetySnapshotId: safetySnapshot.id,
        });
    }
    return { restored: target, safetySnapshot, verified: true };
}