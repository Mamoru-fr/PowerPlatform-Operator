import type { ApplicationContext } from "./context.js";
export type CommandEffect = "READ" | "WRITE" | "CRITICAL";
export interface ApplicationCommand<TInput = unknown, TOutput = unknown> {
    readonly id: string;
    readonly description: string;
    readonly effect: CommandEffect;
    execute(input: TInput, context: ApplicationContext): Promise<TOutput>;
}
export interface CommandDescriptor {
    id: string;
    description: string;
    effect: CommandEffect;
}