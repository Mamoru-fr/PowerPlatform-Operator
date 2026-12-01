import { config } from "../core/config.js";
import { getRequiredEnvironmentValue } from "../core/environment.js";
import { getErrorMessage } from "../core/errors.js";
import { inspectConnectionReference } from "./inspect.js";
async function main(): Promise<void> {
    const logicalName = getRequiredEnvironmentValue("CONNECTION_REFERENCE_LOGICAL_NAME");
    console.log(`Environment: ${config.baseUrl}`);
    console.log("Mode: READ ONLY");
    const result = await inspectConnectionReference(logicalName);
    console.log(JSON.stringify(result, null, 2));
}
main().catch((error) => {
    console.error(getErrorMessage(error));
    process.exitCode = 1;
});