import { mkdir, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { writeDiagnosticArtifact, writeRecoveryArtifact, unwrapArtifact } from "./artifact-policy.js";

const root = resolve("output", "artifact-security-regression");
const diagnosticPath = resolve(root, "diagnostic.json");
const recoveryPath = resolve(root, "recovery.json");
const secrets = {
    dataset: "SECRET_SITE_VALUE",
    table: "SECRET_LIBRARY_VALUE",
    connectionId: "SECRET_CONNECTION_VALUE",
};

await rm(root, { recursive: true, force: true });
await mkdir(root, { recursive: true });
await writeDiagnosticArtifact(diagnosticPath, secrets);
await writeRecoveryArtifact(recoveryPath, secrets);

const diagnosticText = await readFile(diagnosticPath, "utf8");
const recoveryText = await readFile(recoveryPath, "utf8");
for (const secret of Object.values(secrets)) {
    if (diagnosticText.includes(secret)) {
        throw new Error(`Diagnostic artifact leaked '${secret}'.`);
    }
    if (!recoveryText.includes(secret)) {
        throw new Error(`Recovery artifact did not preserve '${secret}'.`);
    }
}
const diagnostic = JSON.parse(diagnosticText) as Record<string, unknown>;
const recovery = JSON.parse(recoveryText) as Record<string, unknown>;
if (diagnostic.artifactSecurityClass !== "DIAGNOSTIC") {
    throw new Error("Diagnostic security class marker is missing.");
}
if (recovery.artifactSecurityClass !== "RECOVERY") {
    throw new Error("Recovery security class marker is missing.");
}
const restored = unwrapArtifact<typeof secrets>(recovery);
if (restored.connectionId !== secrets.connectionId) {
    throw new Error("Recovery artifact could not be unwrapped.");
}
console.log("PASS: diagnostic artifacts are redacted and recovery artifacts remain exact");