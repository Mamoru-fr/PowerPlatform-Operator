import type { ApplicationContext } from "./context.js";
export type CommandEffect = "READ" | "WRITE" | "CRITICAL";

/**
 * Phase M — self-describing registry. Help is declared NEXT TO the command
 * (one source: the registry feeds the CLI, the MCP and the future UI),
 * so an AI or a human knows how to call it without reading the code.
 */
export interface CommandHelp {
    /** What `input` must look like (field names, shapes, units). */
    input?: string;
    /** A canonical, copyable example input. */
    example?: unknown;
    /** True for catalog entries without a controller yet: they run via their dedicated CLI script, not through operator_run. */
    catalogOnly?: boolean;
}

export interface ApplicationCommand<TInput = unknown, TOutput = unknown> {
    readonly id: string;
    readonly description: string;
    readonly effect: CommandEffect;
    readonly help?: CommandHelp;
    execute(input: TInput, context: ApplicationContext): Promise<TOutput>;
}
export interface CommandDescriptor {
    id: string;
    description: string;
    effect: CommandEffect;
    help?: CommandHelp;
}
