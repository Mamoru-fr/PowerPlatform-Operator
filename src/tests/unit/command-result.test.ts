import { describe, expect, it } from "vitest";
import type { AccessToken } from "@azure/identity";
import { OperatorError } from "../../lib/core/errors.js";
import { CommandRegistry } from "../../application/registry.js";
import type { ApplicationCommand, CommandEffect } from "../../application/command.js";
import type { ApplicationContext } from "../../application/context.js";
import { catalogCommands } from "../../application/commands/catalog.js";
import { commandFailure, commandOk, toCommandResult } from "../../application/result.js";
import type { CommandResult } from "../../application/result.js";
import { runCommand } from "../../application/run.js";
import { brickListCommand } from "../../application/controllers/bricks.js";
import type { BrickListOutput } from "../../application/controllers/bricks.js";

function localRegistry(commands: ApplicationCommand<unknown, unknown>[]): CommandRegistry {
    const registry = new CommandRegistry();
    for (const command of commands) {
        registry.register(command);
    }
    return registry;
}

function stubCommand(id: string, effect: CommandEffect, behavior: () => Promise<unknown>): ApplicationCommand<unknown, unknown> {
    return {
        id,
        description: `stub ${id}`,
        effect,
        execute: behavior,
    };
}

describe("CommandResult contract (D9.1)", () => {
    it("commandOk wraps data in the success branch", () => {
        const result: CommandResult<number> = commandOk(42);
        expect(result).toEqual({ ok: true, data: 42 });
    });

    it("commandFailure carries a catalog code, message and suggestion", () => {
        const result: CommandResult<never> = commandFailure("FLOW_NOT_FOUND", "flow missing", { flowId: "x" });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_NOT_FOUND");
            expect(result.message).toBe("flow missing");
            expect(result.details).toEqual({ flowId: "x" });
        }
    });

    it("toCommandResult maps a cataloged OperatorError to human message + suggestion", () => {
        const result = toCommandResult(new OperatorError("FLOW_NOT_FOUND", "raw message"));
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_NOT_FOUND");
            expect(result.message).not.toBe("raw message");
            expect(result.message.length).toBeGreaterThan(0);
            expect(typeof result.suggestion).toBe("string");
        }
    });

    it("toCommandResult keeps an uncataloged OperatorError code and message as-is", () => {
        const result = toCommandResult(new OperatorError("SOME_FUTURE_CODE", "raw message"));
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("SOME_FUTURE_CODE");
            expect(result.message).toBe("raw message");
        }
    });

    it("toCommandResult maps a non-Operator error to a failure without inventing a code", () => {
        const result = toCommandResult(new Error("boom"));
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("UNEXPECTED_ERROR");
            expect(result.message).toBe("boom");
        }
    });
});

describe("runCommand (D9.2 — the station master)", () => {
    it("resolves the command by id and returns its data", async () => {
        const registry = localRegistry([
            brickListCommand as unknown as ApplicationCommand<unknown, unknown>,
        ]);
        const result = await runCommand<void, BrickListOutput>("brick.list", undefined, { registry });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(Array.isArray(result.data)).toBe(true);
            expect(result.data.length).toBeGreaterThan(0);
        }
    });

    it("rejects an unknown command id with the cataloged code", async () => {
        const registry = localRegistry([]);
        const result = await runCommand("nope.nope", undefined, { registry });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("COMMAND_NOT_FOUND");
        }
    });

    it("enforces the write policy before execute", async () => {
        let executed = false;
        const registry = localRegistry([
            stubCommand("demo.write", "WRITE", async () => {
                executed = true;
                return null;
            }),
        ]);
        const refused = await runCommand("demo.write", undefined, { registry });
        expect(refused.ok).toBe(false);
        if (!refused.ok) {
            expect(refused.code).toBe("WRITE_CONFIRMATION_REQUIRED");
        }
        expect(executed).toBe(false);

        const allowed = await runCommand("demo.write", undefined, { registry, confirmedWrite: true });
        expect(allowed.ok).toBe(true);
        expect(executed).toBe(true);
    });

    it("answers catalog-only stubs with the cataloged CATALOG_ONLY_COMMAND code, not UNEXPECTED_ERROR", async () => {
        // snapshot.restore est un contrôleur réel (tranche WRITE) ; le stub
        // témoin est un restant de la même tranche.
        const registry = localRegistry(
            catalogCommands.filter((command) => command.id === "compile.probe"),
        );
        const context: ApplicationContext = {
            auth: {
                tokenProvider: {
                    async getToken(): Promise<AccessToken> {
                        throw new Error("offline test — no token expected");
                    },
                    clearMemoryCache(): void {
                        /* offline test */
                    },
                },
            },
        };
        // les stubs restants sont WRITE : la confirmation d'écriture est
        // nécessaire pour atteindre le stub lui-même (le chef de gare bloque avant).
        const result = await runCommand("compile.probe", undefined, { registry, context, confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("CATALOG_ONLY_COMMAND");
            expect(result.suggestion).toContain("CLI");
        }
    });

    it("converts an OperatorError thrown by execute into a failure result", async () => {
        const registry = localRegistry([
            stubCommand("demo.fail", "READ", async () => {
                throw new OperatorError("FLOW_NOT_FOUND", "raw");
            }),
        ]);
        const result = await runCommand("demo.fail", undefined, { registry });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_NOT_FOUND");
            expect(result.message).not.toBe("raw");
        }
    });
});
