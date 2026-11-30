import { getErrorMessage } from "../core/errors.js";
import { getRequiredEnvironmentValue } from "../core/environment.js";
import { parseFlowId } from "../core/identifiers.js";
import { config } from "../core/config.js";
import { inspectFlowConnections } from "./inspect.js";
async function main(): Promise<void> {
    const flowId = parseFlowId(getRequiredEnvironmentValue("FLOW_ID"));
    console.log(`Environment: ${config.baseUrl}`);
    const result = await inspectFlowConnections(flowId);
    console.log(JSON.stringify(result, null, 2));
    if (result.dataverse.length === 0) {
        process.exitCode = 2;
    }
}
main().catch((error) => {
    console.error(getErrorMessage(error));
    process.exitCode = 1;
});