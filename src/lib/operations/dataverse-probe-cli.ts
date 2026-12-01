import { getErrorMessage } from "../core/errors.js";
import { config } from "../core/config.js";
import { runDataverseCompilerProbe } from "./dataverse-probe.js";
console.log(`Environment: ${config.baseUrl}`);
console.log("DATAVERSE COMPILER PROBE: temporary live definition replacement with mandatory rollback. Flow execution is not requested.");
runDataverseCompilerProbe()
    .then((report) => {
    console.log(JSON.stringify(report, null, 2));
})
    .catch((error) => {
    console.error(getErrorMessage(error));
    process.exitCode = 1;
});