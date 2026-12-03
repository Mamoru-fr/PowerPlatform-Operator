import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AccessToken } from "@azure/identity";

// Mock de la couche réseau (paging) : le repository réel tourne, seul Dataverse est simulé.
const allPagesMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/dataverse/paging.js", () => ({
    allPages: (...args: unknown[]) => allPagesMock(...args),
}));

import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import type { CommandResult } from "../../application/result.js";
import type { EnvironmentVariableInfo } from "../../lib/environment-variables/repository.js";
import type {
    EnvironmentVariableListOutput,
} from "../../application/controllers/environment-variables.js";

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

const DEFINITIONS = [
    {
        environmentvariabledefinitionid: "00000000-0000-4000-8000-000000000001",
        schemaname: "demo_SiteUrl",
        displayname: "Site URL",
        defaultvalue: "https://default.example",
        type: 1,
    },
];
const VALUES = [
    {
        environmentvariablevalueid: "00000000-0000-4000-8000-000000000002",
        _environmentvariabledefinitionid_value: "00000000-0000-4000-8000-000000000001",
        value: "https://current.example",
        createdon: "2026-12-01T10:00:00Z",
        "@odata.etag": 'W/"42"',
    },
];

async function run<TOutput, TInput = unknown>(id: string, input: TInput): Promise<CommandResult<TOutput>> {
    return runCommand<TInput, TOutput>(id, input, { context });
}

describe("contrôleurs environment-variable.* READ (offline — mock paging, repository réel)", () => {
    beforeEach(() => {
        allPagesMock.mockReset();
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.includes("environmentvariabledefinitions")) {
                return DEFINITIONS;
            }
            if (path.includes("environmentvariablevalues")) {
                return VALUES;
            }
            throw new Error(`unexpected paging call: ${path}`);
        });
    });

    it("environment-variable.list renvoie définitions et valeurs effectives", async () => {
        const result = await run<EnvironmentVariableListOutput>("environment-variable.list", {});
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.count).toBe(1);
            const variable: EnvironmentVariableInfo = result.data.variables[0];
            expect(variable.schemaName).toBe("demo_SiteUrl");
            expect(variable.currentValue).toBe("https://current.example");
            expect(variable.effectiveValue).toBe("https://current.example");
            expect(variable.valueEtag).toBe('W/"42"');
        }
        expect(allPagesMock).toHaveBeenCalledWith(
            expect.stringContaining("environmentvariablevalues?"),
            undefined,
            { tokenProvider: context.auth.tokenProvider },
        );
    });

    it("environment-variable.resolve résout une variable par schema name", async () => {
        const result = await run<EnvironmentVariableInfo>("environment-variable.resolve", { schemaName: "demo_siteurl" });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.schemaName).toBe("demo_SiteUrl");
            expect(result.data.effectiveValue).toBe("https://current.example");
        }
    });

    it("environment-variable.resolve sans schemaName est refusé (négatif)", async () => {
        const result = await run<EnvironmentVariableInfo>("environment-variable.resolve", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("ENV_VAR_NAME_MISSING");
        }
    });

    it("environment-variable.resolve répond ENVIRONMENT_VARIABLE_NOT_FOUND pour un schema name inconnu (négatif)", async () => {
        const result = await run<EnvironmentVariableInfo>("environment-variable.resolve", { schemaName: "demo_Inconnue" });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("ENVIRONMENT_VARIABLE_NOT_FOUND");
            expect(result.suggestion).toBeTruthy();
        }
    });

    it("environment-variable.resolve répond ENVIRONMENT_VARIABLE_VALUE_MISSING sans valeur courante ni défaut (négatif)", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.includes("environmentvariabledefinitions")) {
                return [{ ...DEFINITIONS[0], schemaname: "demo_Vide", defaultvalue: undefined }];
            }
            if (path.includes("environmentvariablevalues")) {
                return [];
            }
            throw new Error(`unexpected paging call: ${path}`);
        });
        const result = await run<EnvironmentVariableInfo>("environment-variable.resolve", { schemaName: "demo_Vide" });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("ENVIRONMENT_VARIABLE_VALUE_MISSING");
        }
    });

    it("les environment-variable.* READ sont enregistrés comme contrôleurs réels", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        const registry = getCommandRegistry();
        for (const id of ["environment-variable.list", "environment-variable.resolve"]) {
            const descriptor = registry.list().find((command) => command.id === id);
            expect(descriptor).toBeDefined();
        }
    });
});
