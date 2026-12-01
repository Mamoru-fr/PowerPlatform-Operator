import { config } from "../../core/config.js";
import { getErrorMessage } from "../../core/errors.js";
import { runIntegrationAddProbe } from "./add-probe.js";

console.log(`Environment: ${config.baseUrl}`);
console.log("INTEGRATION ADD PROBE: modifies a disposable flow definition, verifies the added action, never runs the flow, then restores the original definition.");
runIntegrationAddProbe()
    .then((report) => {
        console.log(JSON.stringify(report, null, 2));
    })
    .catch((error) => {
        console.error(getErrorMessage(error));
        process.exitCode = 1;
    });