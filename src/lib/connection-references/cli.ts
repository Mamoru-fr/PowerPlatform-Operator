import { config } from "../core/config.js";
import { getOptionalEnvironmentValue, getRequiredEnvironmentValue } from "../core/environment.js";
import { listEnvironmentConnectionReferences, resolveEnvironmentConnectionReference } from "./repository.js";
import { partiallyMask } from "../security/redaction.js";

const command = process.argv[2] ?? "list";
console.log(`Environment: ${config.baseUrl}`);
if (command === "list") {
    const solutionId = getOptionalEnvironmentValue("SOLUTION_ID");
    listEnvironmentConnectionReferences(solutionId).then((items) => {
        console.table(items.map((item) => ({
            LogicalName: item.logicalName,
            DisplayName: item.displayName,
            ConnectionId: partiallyMask(item.connectionId),
            ConnectorId: item.connectorId,
        })));
    }).catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
}
else if (command === "resolve") {
    resolveEnvironmentConnectionReference({
        connectorId: getRequiredEnvironmentValue("CONNECTOR_ID"),
        solutionId: getOptionalEnvironmentValue("SOLUTION_ID"),
        logicalName: getOptionalEnvironmentValue("CONNECTION_REFERENCE_LOGICAL_NAME"),
    }).then((item) => {
            const reveal = getOptionalEnvironmentValue("REVEAL_CONNECTION_REFERENCE_VALUE") === "YES";
            console.log(JSON.stringify(reveal ? item : { ...item, connectionId: partiallyMask(item.connectionId) }, null, 2));
        })
        .catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
}
else {
    console.error(`Unknown connection-reference command '${command}'. Expected list or resolve.`);
    process.exitCode = 1;
}