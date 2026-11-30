import { catalogCommands } from "./commands/catalog.js";
import { brickListCommand } from "./controllers/bricks.js";
import { CommandRegistry } from "./registry.js";

let registry: CommandRegistry | null = null;
export function getCommandRegistry(): CommandRegistry {
    if (!registry) {
        registry = new CommandRegistry();
        registry.register(brickListCommand);
        for (const command of catalogCommands) {
            registry.register(command);
        }
    }
    return registry;
}
