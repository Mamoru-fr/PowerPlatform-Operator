import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

// Mock de l'orchestration : aucun réseau, aucun fichier réel.
const runCommandMock = vi.hoisted(() => vi.fn());
vi.mock("../../application/run.js", () => ({
    runCommand: (...args: unknown[]) => runCommandMock(...args),
}));

const readFileSyncMock = vi.hoisted(() => vi.fn());
vi.mock("node:fs", () => ({
    readFileSync: (...args: unknown[]) => readFileSyncMock(...args),
}));

import { handlePlanPushCommand } from "../../cli/actions/plan-push.js";

const PLAN_OK = {
    ok: true,
    data: {
        flowName: "Flow test",
        summary: "Ce push : 1 ajoutée(s), 0 inchangée(s).",
        added: [{ id: "actions/new", brick: "core.compose" }],
        removed: [],
        changed: [],
        moved: [{ id: "actions/Named_item", brick: "core.compose", fromContainer: "actions/Process_items", toContainer: null }],
        unchanged: 0,
    },
};

describe("action CLI plan-push (le câblage, pas la logique)", () => {
    beforeEach(() => {
        runCommandMock.mockReset();
        readFileSyncMock.mockReset();
        readFileSyncMock.mockReturnValue("{}");
        process.env.FLOW_ID = "a96ba763-2cf7-7e31-cb44-026a8a01cb1e";
        process.env.IR_FILE = "/tmp/ir.json";
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
        delete process.env.FLOW_ID;
        delete process.env.IR_FILE;
        process.exitCode = undefined;
    });

    it("laisse le dispatch continuer pour une autre commande", async () => {
        expect(await handlePlanPushCommand("inspect")).toBe(false);
        expect(runCommandMock).not.toHaveBeenCalled();
    });

    it("exécute flow.plan avec l'IR lu depuis IR_FILE", async () => {
        runCommandMock.mockResolvedValue(PLAN_OK);
        const handled = await handlePlanPushCommand("plan-push");
        expect(handled).toBe(true);
        expect(runCommandMock).toHaveBeenCalledWith("flow.plan", {
            flowId: "a96ba763-2cf7-7e31-cb44-026a8a01cb1e",
            proposedIR: {},
        });
        expect(readFileSyncMock).toHaveBeenCalledWith("/tmp/ir.json", "utf8");
    });

    it("affiche les déplacements (structure) dans le rapport", async () => {
        const logs: string[] = [];
        vi.spyOn(console, "log").mockImplementation((line: string) => logs.push(line));
        runCommandMock.mockResolvedValue(PLAN_OK);
        await handlePlanPushCommand("plan-push");
        expect(logs.some((l) => l.includes("DEPLACEMENT") && l.includes("actions/Named_item"))).toBe(true);
    });

    it("échoue bruyamment (exit 1) quand le contrôleur refuse", async () => {
        const errors: string[] = [];
        vi.spyOn(console, "error").mockImplementation((line: string) => errors.push(line));
        runCommandMock.mockResolvedValue({
            ok: false,
            code: "DATAVERSE_NOT_FOUND",
            message: "Dataverse 404: not found",
            suggestion: "Vérifier FLOW_ID.",
        });
        const handled = await handlePlanPushCommand("plan-push");
        expect(handled).toBe(true);
        expect(process.exitCode).toBe(1);
        expect(errors.join("\n")).toContain("DATAVERSE_NOT_FOUND");
    });

    it("rejette une variable d'environnement manquante", async () => {
        delete process.env.IR_FILE;
        await expect(handlePlanPushCommand("plan-push")).rejects.toThrow("IR_FILE");
    });
});
