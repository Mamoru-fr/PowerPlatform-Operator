import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "../core/config.js";
import { getOptionalEnvironmentValue } from "../core/environment.js";
import { inspectImpact } from "./impact.js";
import type { WorkspaceIndex } from "./model.js";
function required(name: string) {
    const value = process.env[name]?.trim();
    if (!value)
        throw new Error(`Missing ${name}.`);
    return value;
}
async function main() {
    if (getOptionalEnvironmentValue("DATAVERSE_URL")) {
        console.log(`Environment: ${config.baseUrl}`);
    }
    const solutionId = required("SOLUTION_ID");
    const query = process.env.RESOURCE_ID?.trim() || process.env.RESOURCE_NAME?.trim();
    if (!query)
        throw new Error("Missing RESOURCE_ID or RESOURCE_NAME.");
    const path = resolve(config.outputDir, "workspace-index", solutionId, "index.json");
    const index = JSON.parse(await readFile(path, "utf8")) as WorkspaceIndex;
    console.log(JSON.stringify(inspectImpact(index, query, process.env.RESOURCE_TYPE?.trim()), null, 2));
}
main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});