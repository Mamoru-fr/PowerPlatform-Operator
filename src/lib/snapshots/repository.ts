import { mkdir, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "../core/config.js";
import { OperatorError } from "../core/errors.js";
import { readJsonFile, writeJsonFile } from "../core/json.js";
import { writeRecoveryArtifact } from "../security/artifact-policy.js";
import type { SnapshotManifest } from "./model.js";
export function snapshotRoot(): string {
    return resolve(config.outputDir, "snapshots");
}
export function snapshotDirectory(id: string): string {
    return resolve(snapshotRoot(), id);
}
export async function saveSnapshotManifest(manifest: SnapshotManifest): Promise<void> {
    await mkdir(snapshotDirectory(manifest.id), { recursive: true });
    await writeJsonFile(resolve(snapshotDirectory(manifest.id), "manifest.json"), manifest);
}
export async function saveSnapshotClientdata(id: string, clientdata: string): Promise<void> {
    await mkdir(snapshotDirectory(id), { recursive: true });
    await writeRecoveryArtifact(resolve(snapshotDirectory(id), "clientdata.json"), JSON.parse(clientdata));
}
export async function loadSnapshotManifest(id: string): Promise<SnapshotManifest> {
    try {
        return await readJsonFile<SnapshotManifest>(resolve(snapshotDirectory(id), "manifest.json"));
    }
    catch (error: unknown) {
        if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") {
            throw new OperatorError("SNAPSHOT_NOT_FOUND", `No snapshot '${id}' in the local store.`, { snapshotId: id });
        }
        throw error;
    }
}
export async function loadSnapshotClientdata(id: string): Promise<string> {
    const value = await readJsonFile<unknown>(resolve(snapshotDirectory(id), "clientdata.json"));
    return JSON.stringify(value);
}
export async function listSnapshotManifests(): Promise<SnapshotManifest[]> {
    await mkdir(snapshotRoot(), { recursive: true });
    const entries = await readdir(snapshotRoot(), { withFileTypes: true });
    const manifests: SnapshotManifest[] = [];
    for (const entry of entries) {
        if (!entry.isDirectory())
            continue;
        try {
            manifests.push(await loadSnapshotManifest(entry.name));
        }
        catch {
            // Ignore incomplete directories; a snapshot is valid only with a manifest.
        }
    }
    return manifests.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
}