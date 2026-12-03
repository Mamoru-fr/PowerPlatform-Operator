import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AccessToken } from "@azure/identity";

// Mock des services : aucun appel réseau réel dans ces tests.
const listResourceMock = vi.hoisted(() => vi.fn());
const inspectSolutionMock = vi.hoisted(() => vi.fn());
const listSolutionComponentsMock = vi.hoisted(() => vi.fn());
const exploreSolutionMock = vi.hoisted(() => vi.fn());
const saveSolutionContextMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/resources.js", () => ({
    listResource: (...args: unknown[]) => listResourceMock(...args),
    inspectSolution: (...args: unknown[]) => inspectSolutionMock(...args),
    listSolutionComponents: (...args: unknown[]) => listSolutionComponentsMock(...args),
}));
vi.mock("../../lib/solution-explorer.js", () => ({
    exploreSolution: (...args: unknown[]) => exploreSolutionMock(...args),
}));
vi.mock("../../lib/context.js", () => ({
    saveSolutionContext: (...args: unknown[]) => saveSolutionContextMock(...args),
}));

import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import type { CommandResult } from "../../application/result.js";
import { OperatorError } from "../../lib/core/errors.js";
import type {
    SolutionListOutput,
    SolutionInspectOutput,
    SolutionComponentListInput,
    SolutionExploreOutput,
    SolutionContextOutput,
} from "../../application/controllers/solutions.js";
import type { SolutionComponentSummary } from "../../lib/resources.js";

const SOLUTION_ID = "00000000-0000-4000-8000-000000000007";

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

async function run<TOutput, TInput = unknown>(id: string, input: TInput): Promise<CommandResult<TOutput>> {
    return runCommand<TInput, TOutput>(id, input, { context });
}

describe("contrôleurs solution.* READ (offline — services mockés)", () => {
    beforeEach(() => {
        listResourceMock.mockReset();
        inspectSolutionMock.mockReset();
        listSolutionComponentsMock.mockReset();
        exploreSolutionMock.mockReset();
        saveSolutionContextMock.mockReset();
        listResourceMock.mockResolvedValue([
            { solutionid: SOLUTION_ID, uniquename: "demo_pilote", friendlyname: "Pilote", ismanaged: false, version: "1.0.0" },
        ]);
        inspectSolutionMock.mockResolvedValue({ solutionid: SOLUTION_ID, uniquename: "demo_pilote", friendlyname: "Pilote", ismanaged: false, version: "1.0.0" });
        listSolutionComponentsMock.mockResolvedValue([{
            type: 29,
            label: "Workflow/Process",
            id: "c1b1b832-cc2e-42d2-8e33-05a6eabc1234",
            name: "Pilote",
            isCustom: null,
        } satisfies SolutionComponentSummary]);
        exploreSolutionMock.mockResolvedValue({ dir: "./output/executions/solution-explore", summary: { solution: {}, componentCount: 2, counts: { workflow: 2 } } });
        saveSolutionContextMock.mockResolvedValue({ dir: "./output/contexts/solution", context: { contextVersion: 1, scope: { type: "solution", id: SOLUTION_ID } } });
    });

    it("solution.list renvoie les solutions et leur compte", async () => {
        const result = await run<SolutionListOutput>("solution.list", {});
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.count).toBe(1);
            expect(result.data.solutions[0]?.uniquename).toBe("demo_pilote");
        }
        expect(listResourceMock).toHaveBeenCalledWith("solution");
    });

    it("solution.inspect renvoie la solution demandée", async () => {
        const result = await run<SolutionInspectOutput>("solution.inspect", { solutionId: SOLUTION_ID });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.solutionid).toBe(SOLUTION_ID);
        }
        expect(inspectSolutionMock).toHaveBeenCalledWith(SOLUTION_ID);
    });

    it("solution.inspect sans solutionId est refusé (négatif)", async () => {
        const result = await run<SolutionInspectOutput>("solution.inspect", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("SOLUTION_ID_MISSING");
        }
    });

    it("solution.inspect remonte le code catalogué d'une solution introuvable (négatif)", async () => {
        inspectSolutionMock.mockRejectedValue(new OperatorError("DATAVERSE_NOT_FOUND", "Dataverse 404: not found"));
        const result = await run<SolutionInspectOutput>("solution.inspect", { solutionId: "00000000-0000-0000-0000-000000000000" });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("DATAVERSE_NOT_FOUND");
            expect(result.suggestion).toBeTruthy();
        }
    });

    it("solution.explore explore les composants et renvoie le résumé", async () => {
        const result = await run<SolutionExploreOutput>("solution.explore", { solutionId: SOLUTION_ID });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.summary.componentCount).toBe(2);
            expect(result.data.dir).toContain("solution-explore");
        }
        expect(exploreSolutionMock).toHaveBeenCalledWith(SOLUTION_ID);
    });

    it("solution.explore sans solutionId est refusé (négatif)", async () => {
        const result = await run<SolutionExploreOutput>("solution.explore", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("SOLUTION_ID_MISSING");
        }
    });

    it("solution.context construit le contexte de solution", async () => {
        const result = await run<SolutionContextOutput>("solution.context", { solutionId: SOLUTION_ID });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.context.scope).toEqual({ type: "solution", id: SOLUTION_ID });
        }
        expect(saveSolutionContextMock).toHaveBeenCalledWith(SOLUTION_ID);
    });

    it("solution.context sans solutionId est refusé (négatif)", async () => {
        const result = await run<SolutionContextOutput>("solution.context", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("SOLUTION_ID_MISSING");
        }
    });

    it("solution.component.list résout les composants et accepte ses filtres optionnels", async () => {
        const result = await run<SolutionComponentSummary[], SolutionComponentListInput>(
            "solution.component.list",
            { solutionId: SOLUTION_ID, componentType: 29, nameContains: "Pilote" },
        );
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data[0]?.name).toBe("Pilote");
        }
        expect(listSolutionComponentsMock).toHaveBeenCalledWith(SOLUTION_ID, {
            componentType: 29,
            nameContains: "Pilote",
        });
    });

    it("solution.component.list rejette un code de type invalide (négatif)", async () => {
        const result = await run("solution.component.list", {
            solutionId: SOLUTION_ID,
            componentType: -1,
        });
        expect(result.ok).toBe(false);
        expect(listSolutionComponentsMock).not.toHaveBeenCalled();
    });

    it("les solution.* READ sont enregistrés comme contrôleurs réels", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        const registry = getCommandRegistry();
        for (const id of [
            "solution.list",
            "solution.inspect",
            "solution.explore",
            "solution.context",
            "solution.component.list",
        ]) {
            const descriptor = registry.list().find((command) => command.id === id);
            expect(descriptor).toBeDefined();
        }
    });
});
