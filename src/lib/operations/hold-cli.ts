import { config } from "../core/config.js";
import { getErrorMessage } from "../core/errors.js";
import { holdCompilerProbe, restoreCompilerHold } from "./hold.js";
async function main() {
    const command = process.argv[2];
    console.log(`Environment: ${config.baseUrl}`);
    if (command === "hold") {
        console.log("LIVE COMPILER HOLD: target remains modified until explicit restore.");
        console.log(JSON.stringify(await holdCompilerProbe(), null, 2));
        return;
    }
    if (command === "restore") {
        console.log("COMPILER HOLD RESTORE: restores only if held definition hash is unchanged.");
        console.log(JSON.stringify(await restoreCompilerHold(), null, 2));
        return;
    }
    throw new Error("Usage: hold|restore");
}
main().catch(error => {
    console.error(getErrorMessage(error));
    process.exitCode = 1;
});