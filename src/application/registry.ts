import { OperatorError } from "../lib/core/errors.js";
import type { ApplicationCommand, CommandDescriptor, } from "./command.js";
export class CommandRegistry {
    private readonly commands = new Map<string, ApplicationCommand<unknown, unknown>>();
    register<TInput, TOutput>(command: ApplicationCommand<TInput, TOutput>): void {
        if (this.commands.has(command.id)) {
            throw new OperatorError("DUPLICATE_COMMAND", `Command '${command.id}' is already registered.`);
        }
        this.commands.set(command.id, command as ApplicationCommand<unknown, unknown>);
    }
    require<TInput = unknown, TOutput = unknown>(id: string): ApplicationCommand<TInput, TOutput> {
        const command = this.commands.get(id);
        if (!command) {
            throw new OperatorError("COMMAND_NOT_FOUND", `Command '${id}' is not registered.`);
        }
        return command as ApplicationCommand<TInput, TOutput>;
    }
    list(): CommandDescriptor[] {
        return [...this.commands.values()]
            .map((command) => ({
                id: command.id,
                description: command.description,
                effect: command.effect,
                ...(command.help
                    ? { help: { ...command.help, catalogOnly: command.help.catalogOnly === true } }
                    : {}),
            }))
            .sort((left, right) => left.id.localeCompare(right.id));
    }
}