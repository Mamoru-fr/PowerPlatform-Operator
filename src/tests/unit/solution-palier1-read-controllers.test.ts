import { describe, expect, it } from "vitest";
import { getCommandRegistry } from "../../application/default-registry.js";
import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import type { AccessToken } from "@azure/identity";

const context: ApplicationContext = {
    auth: {
        tokenProvider: {
            async getToken(): Promise<AccessToken> {
                throw new Error("offline test — no token expected");
            },
            clearMemoryCache(): void {},
        },
    },
};

const solutionListCommands = [
    "app.list",
    "webresource.list",
    "view.list",
    "optionset.list",
    "role.list",
    "bot.list",
    "powerpages.tree",
];

describe("solution palier 1 read controllers", () => {
    it("registers every T4 command as READ", () => {
        const commands = getCommandRegistry().list();
        const expected = [
            ...solutionListCommands,
            "app.inspect",
            "webresource.inspect",
        ];

        for (const id of expected) {
            expect(commands.find((command) => command.id === id)?.effect).toBe("READ");
        }
    });

    it("rejects list commands without a solution id", async () => {
        for (const id of solutionListCommands) {
            const result = await runCommand(id, {}, { context });

            expect(result.ok, id).toBe(false);
            if (!result.ok) {
                expect(result.code, id).toBe("SOLUTION_ID_MISSING");
            }
        }
    });

    it("rejects invalid inspect inputs before any live request", async () => {
        const invalidApp = await runCommand("app.inspect", {
            appId: "c1b1b832-cc2e-42d2-8e33-05a6eabc1234",
            kind: "unknown",
        }, { context });
        const missingWebresource = await runCommand("webresource.inspect", {}, { context });
        const invalidWebresource = await runCommand("webresource.inspect", {
            webResourceId: "not-a-guid",
        }, { context });

        expect(invalidApp.ok).toBe(false);
        expect(missingWebresource.ok).toBe(false);
        expect(invalidWebresource.ok).toBe(false);
    });
});
