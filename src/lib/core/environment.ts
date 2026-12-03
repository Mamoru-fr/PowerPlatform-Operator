import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const localEnvPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../../.env");

function loadLocalEnvironment(): void {
    let contents: string;
    try {
        contents = readFileSync(localEnvPath, "utf8");
    } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            return;
        }
        throw error;
    }

    const values = dotenv.parse(contents);
    for (const name of ["DATAVERSE_URL", "SOLUTION_ID", "TEST_FLOW_ID"]) {
        const value = values[name];
        if (process.env[name] === undefined && value !== undefined) {
            process.env[name] = value;
        }
    }
}

loadLocalEnvironment();

export function getOptionalEnvironmentValue(name: string): string | undefined {
    const value = process.env[name]?.trim();
    return value || undefined;
}
export function getRequiredEnvironmentValue(name: string): string {
    const value = getOptionalEnvironmentValue(name);
    if (!value) {
        throw new Error(`Missing ${name}.`);
    }
    return value;
}
export function requireEnvironmentConfirmation(name: string, expectedValue = "YES"): void {
    if (process.env[name] !== expectedValue) {
        throw new Error(`Set ${name}=${expectedValue}.`);
    }
}