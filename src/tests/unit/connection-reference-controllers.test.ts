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
import type { EnvironmentConnectionReference } from "../../lib/connection-references/repository.js";
import type { ConnectionReferenceListOutput } from "../../application/controllers/connection-references.js";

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

const SOLUTION_ID = "bd51be4f-9c2a-4e8a-bf5f-7a1d2e3f4a5b";
const REFERENCES = [
    {
        connectionreferenceid: "33333333-3333-4333-8333-333333333333",
        connectionreferencelogicalname: "agl_sharedcommondataserviceforapps_cdf1f",
        connectionreferencedisplayname: "Dataverse",
        connectorid: "https://unitedstates001.dynamics.com/commondataserviceforapps",
        connectionid: "44444444-4444-4444-8444-444444444444",
    },
    {
        connectionreferenceid: "55555555-5555-4555-8555-555555555555",
        connectionreferencelogicalname: "agl_sharedsharepointonline_b543e",
        connectionreferencedisplayname: "SharePoint",
        connectorid: "https://unitedstates001.dynamics.com/sharedsharepointonline",
        connectionid: "66666666-6666-4666-8666-666666666666",
    },
];

async function run<TOutput, TInput = unknown>(id: string, input: TInput): Promise<CommandResult<TOutput>> {
    return runCommand<TInput, TOutput>(id, input, { context });
}

describe("contrôleurs connection-reference.* READ (offline — mock paging, repository réel)", () => {
    beforeEach(() => {
        allPagesMock.mockReset();
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.includes("connectionreferences")) {
                // Le filtrage par solution est serveur (leçon AGL §1.4.1) : le mock
                // simule Dataverse — seule la référence de la solution remonte.
                if (path.includes(`$filter=_solutionid_value eq ${SOLUTION_ID}`)) {
                    return [REFERENCES[0]!];
                }
                return REFERENCES;
            }
            throw new Error(`unexpected paging call: ${path}`);
        });
    });

    it("connection-reference.list renvoie les références de l'environnement", async () => {
        const result = await run<ConnectionReferenceListOutput>("connection-reference.list", {});
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.count).toBe(2);
            expect(result.data.references[0]?.logicalName).toBe("agl_sharedcommondataserviceforapps_cdf1f");
        }
    });

    it("connection-reference.list filtre par solution quand solutionId est fourni", async () => {
        const result = await run<ConnectionReferenceListOutput>("connection-reference.list", { solutionId: SOLUTION_ID });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.count).toBe(1);
            expect(result.data.references[0]?.logicalName).toBe("agl_sharedcommondataserviceforapps_cdf1f");
        }
    });

    it("connection-reference.resolve résout la référence d'un connecteur (candidat unique)", async () => {
        const result = await run<EnvironmentConnectionReference>("connection-reference.resolve", {
            connectorId: "https://unitedstates001.dynamics.com/commondataserviceforapps",
        });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.logicalName).toBe("agl_sharedcommondataserviceforapps_cdf1f");
            expect(result.data.connectionId).toBe("44444444-4444-4444-8444-444444444444");
        }
    });

    it("connection-reference.resolve sans connectorId est refusé (négatif)", async () => {
        const result = await run<EnvironmentConnectionReference>("connection-reference.resolve", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("CONNECTOR_ID_MISSING");
        }
    });

    it("connection-reference.resolve répond CONNECTION_REFERENCE_NOT_FOUND pour un connecteur sans référence (négatif)", async () => {
        const result = await run<EnvironmentConnectionReference>("connection-reference.resolve", {
            connectorId: "https://unitedstates001.dynamics.com/sharedsql",
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("CONNECTION_REFERENCE_NOT_FOUND");
            expect(result.suggestion).toBeTruthy();
        }
    });

    it("connection-reference.resolve répond CONNECTION_REFERENCE_INCOMPLETE sans connectionId (négatif)", async () => {
        allPagesMock.mockImplementation(async (path: string) => {
            if (path.includes("connectionreferences")) {
                return [{ ...REFERENCES[0], connectionid: null }];
            }
            throw new Error(`unexpected paging call: ${path}`);
        });
        const result = await run<EnvironmentConnectionReference>("connection-reference.resolve", {
            connectorId: "https://unitedstates001.dynamics.com/commondataserviceforapps",
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("CONNECTION_REFERENCE_INCOMPLETE");
        }
    });

    it("les connection-reference.* READ sont enregistrés comme contrôleurs réels (plus catalogOnly)", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        const registry = getCommandRegistry();
        for (const id of ["connection-reference.list", "connection-reference.resolve"]) {
            const descriptor = registry.list().find((command) => command.id === id);
            expect(descriptor).toBeDefined();
            expect(descriptor?.help?.catalogOnly).toBe(false);
        }
    });
});
