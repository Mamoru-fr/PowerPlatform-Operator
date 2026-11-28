import { catalogCommands } from "./commands/catalog.js";
import { CommandRegistry } from "./registry.js";
let registry: CommandRegistry | null = null;
export function getCommandRegistry(): CommandRegistry {
    if (!registry) {
        registry = new CommandRegistry();
        for (const command of catalogCommands) {
            registry.register(command);
        }
    }
    return registry;
}