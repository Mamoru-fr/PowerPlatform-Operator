import { getErrorMessage } from "../core/errors.js";
import { config } from "../core/config.js";
import { runCompilerProbe } from "./probe.js";
async function main(): Promise<void> {
    console.log(`Environment: ${config.baseUrl}`);
    console.log("LIVE COMPILER PROBE: target will be modified temporarily and rolled back in the same command.");
    const report = await runCompilerProbe();
    console.log(JSON.stringify(report, null, 2));
}
main().catch((error) => {
    console.error(getErrorMessage(error));
    process.exitCode = 1;
});