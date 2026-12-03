import { readFileSync } from "node:fs";
import dotenv from "dotenv";

function loadLocalEnvironment(): void {
    let contents: string;
    try {
        contents = readFileSync(".env", "utf8");
    } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            return;
        }
        throw error;
    }

    const values = dotenv.parse(contents);
    for (const name of ["SOLUTION_ID", "TEST_FLOW_ID"]) {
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