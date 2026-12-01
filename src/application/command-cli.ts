import { getErrorMessage } from "../lib/core/errors.js";
import { runCommand } from "./run.js";
import { getCommandRegistry } from "./default-registry.js";

function printCommands(): void {
    const registry = getCommandRegistry();
    console.table(registry.list());
}

async function main(): Promise<void> {
    const action = process.argv[2];
    if (action === "list") {
        printCommands();
        return;
    }
    if (action === "run") {
        const id = process.argv[3];
        if (!id) {
            throw new Error("Usage: tsx src/application/command-cli.ts run <command-id>");
        }
        const result = await runCommand(id, undefined);
        console.log(JSON.stringify(result, null, 2));
        if (!result.ok) {
            process.exitCode = 1;
        }
        return;
    }
    throw new Error("Usage: tsx src/application/command-cli.ts [list | run <command-id>]");
}

main().catch((error) => {
    console.error(getErrorMessage(error));
    process.exitCode = 1;
});
