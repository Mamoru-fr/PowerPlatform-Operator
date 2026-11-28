import { writeFile } from "node:fs/promises";
import { redactForArtifact } from "./redaction.js";

export type ArtifactSecurityClass = "DIAGNOSTIC" | "RECOVERY";

export interface ArtifactEnvelope<T> {
    artifactSecurityClass: ArtifactSecurityClass;
    generatedAt: string;
    payload: T;
}

function envelope<T>(securityClass: ArtifactSecurityClass, payload: T): ArtifactEnvelope<T> {
    return {
        artifactSecurityClass: securityClass,
        generatedAt: new Date().toISOString(),
        payload,
    };
}

export async function writeDiagnosticArtifact(path: string, value: unknown): Promise<void> {
    const secured = envelope("DIAGNOSTIC", redactForArtifact(value));
    await writeFile(path, JSON.stringify(secured, null, 2), "utf8");
}

export async function writeRecoveryArtifact(path: string, value: unknown): Promise<void> {
    const secured = envelope("RECOVERY", value);
    await writeFile(path, JSON.stringify(secured, null, 2), "utf8");
}

export function unwrapArtifact<T>(value: unknown): T {
    if (value && typeof value === "object" && !Array.isArray(value)) {
        const record = value as Record<string, unknown>;
        if ((record.artifactSecurityClass === "DIAGNOSTIC" || record.artifactSecurityClass === "RECOVERY") && "payload" in record) {
            return record.payload as T;
        }
    }
    return value as T;
}