import { readFile, writeFile } from "node:fs/promises";
import { unwrapArtifact } from "../security/artifact-policy.js";
export async function readJsonFile<T>(path: string): Promise<T> {
    const content = await readFile(path, "utf8");
    return unwrapArtifact<T>(JSON.parse(content));
}
export async function writeJsonFile(path: string, value: unknown): Promise<void> {
    await writeFile(path, JSON.stringify(value, null, 2), "utf8");
}
export function parseJson<T>(value: string): T {
    return JSON.parse(value) as T;
}