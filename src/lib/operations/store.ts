import { mkdir, readFile } from "node:fs/promises";
import { writeRecoveryArtifact, unwrapArtifact } from "../security/artifact-policy.js";
import { resolve } from "node:path";
import { config } from "../core/config.js";
export type Operation = {
    id: string;
    createdAt: string;
    flowId: string;
    flowName: string;
    originalEtag: string;
    originalHash: string;
    patchedHash: string;
    risk: string;
    patch: unknown;
    originalClientdata: string;
    patchedClientdata: string;
    status: "PLANNED" | "APPLIED" | "ROLLED_BACK";
};
export async function saveOperation(op: Operation) {
    await mkdir(config.outputDir, { recursive: true });
    await writeRecoveryArtifact(resolve(config.outputDir, `${op.id}.json`), op);
}
export async function loadOperation(id: string) {
    return unwrapArtifact<Operation>(JSON.parse(await readFile(resolve(config.outputDir, `${id}.json`), "utf8")));
}