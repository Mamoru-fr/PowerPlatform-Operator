import { getErrorMessage } from "../core/errors.js";
import { getCommandRegistry } from "./default-registry.js";
function printCommands(): void {
    const registry = getCommandRegistry();
    console.table(registry.list());
}
async function main(): Promise<void> {
    const action = process.argv[2];
    if (action !== "list") {
        throw new Error("Usage: npm run command:list");
    }
    printCommands();
}
main().catch((error) => {
    console.error(getErrorMessage(error));
    process.exitCode = 1;
});