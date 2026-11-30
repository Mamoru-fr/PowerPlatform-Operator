import type { ApplicationContext } from "./context.js";
import { getApplicationContext } from "./context.js";
import type { CommandEffect } from "./command.js";
import { assertCommandPolicy } from "./policy.js";
import { getCommandRegistry } from "./default-registry.js";
import type { CommandRegistry } from "./registry.js";
import { commandOk } from "./result.js";
import type { CommandResult } from "./result.js";
import { toCommandResult } from "./result.js";

export interface RunCommandOptions {
    /** Defaults to the process registry. */
    registry?: CommandRegistry;
    /** Context override (tests, UI sessions with an injected credential — D7). */
    context?: ApplicationContext;
    confirmedWrite?: boolean;
    confirmedCritical?: boolean;
}

/**
 * D9.2 — the station master. Resolves the command, enforces the policy
 * (the refusing station), executes, and always answers in the same tongue
 * (CommandResult). The CLI, the UI and the CI all travel through here.
 */
export async function runCommand<TInput, TOutput>(
    id: string,
    input: TInput,
    options: RunCommandOptions = {},
): Promise<CommandResult<TOutput>> {
    const registry: CommandRegistry = options.registry ?? getCommandRegistry();
    let effect: CommandEffect;
    let execute: (input: TInput, context: ApplicationContext) => Promise<TOutput>;
    try {
        const command = registry.require<TInput, TOutput>(id);
        effect = command.effect;
        execute = (value, context) => command.execute(value, context);
    } catch (error: unknown) {
        return toCommandResult(error);
    }
    try {
        assertCommandPolicy({
            effect,
            confirmedWrite: options.confirmedWrite,
            confirmedCritical: options.confirmedCritical,
        });
        const context = options.context ?? getApplicationContext();
        const data = await execute(input, context);
        return commandOk(data);
    } catch (error: unknown) {
        return toCommandResult(error);
    }
}
