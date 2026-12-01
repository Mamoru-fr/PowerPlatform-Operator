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

import { handleFlowCreateCommand } from "../../cli/actions/flow-create.js";

const CREATE_OK = {
    ok: true,
    data: {
        flowId: "new-flow-id",
        flowName: "Flow créé",
        statecode: 0,
        statuscode: 1,
        clientdataBytes: 2048,
    },
};

describe("action CLI flow create (le câblage, pas la logique)", () => {
    beforeEach(() => {
        runCommandMock.mockReset();
        readFileSyncMock.mockReset();
        readFileSyncMock.mockReturnValue("{}");
        process.env.FLOW_NAME = "Flow créé";
        process.env.IR_FILE = "/tmp/ir.json";
        process.env.CONFIRM_WRITE = "YES";
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
        delete process.env.FLOW_NAME;
        delete process.env.IR_FILE;
        delete process.env.CONFIRM_WRITE;
        process.exitCode = undefined;
    });

    it("laisse le dispatch continuer pour une autre commande", async () => {
        expect(await handleFlowCreateCommand("inspect")).toBe(false);
        expect(runCommandMock).not.toHaveBeenCalled();
    });

    it("exécute flow.create avec le nom et l'IR lus, confirmation passée au policy", async () => {
        runCommandMock.mockResolvedValue(CREATE_OK);
        const handled = await handleFlowCreateCommand("create");
        expect(handled).toBe(true);
        expect(runCommandMock).toHaveBeenCalledWith(
            "flow.create",
            { name: "Flow créé", ir: {} },
            { confirmedWrite: true },
        );
    });

    it("passe confirmedWrite=false sans CONFIRM_WRITE (le policy refusera)", async () => {
        delete process.env.CONFIRM_WRITE;
        runCommandMock.mockResolvedValue(CREATE_OK);
        await handleFlowCreateCommand("create");
        expect(runCommandMock).toHaveBeenCalledWith(
            "flow.create",
            expect.objectContaining({ name: "Flow créé" }),
            { confirmedWrite: false },
        );
    });

    it("sans FLOW_NAME : le nom vient de l'IR (règle de nommage authoring)", async () => {
        delete process.env.FLOW_NAME;
        readFileSyncMock.mockReturnValue(JSON.stringify({
            version: 1,
            kind: "workflow",
            metadata: { sourceId: "demo", name: "224590 - Send Demande to Validation" },
            nodes: [],
            edges: [],
            warnings: [],
            risk: "LOW",
        }));
        runCommandMock.mockResolvedValue(CREATE_OK);
        await handleFlowCreateCommand("create");
        expect(runCommandMock).toHaveBeenCalledWith(
            "flow.create",
            expect.objectContaining({ name: "224590 - Send Demande to Validation" }),
            { confirmedWrite: true },
        );
    });

    it("affiche l'id du flow créé", async () => {
        const logs: string[] = [];
        vi.spyOn(console, "log").mockImplementation((line: string) => logs.push(line));
        runCommandMock.mockResolvedValue(CREATE_OK);
        await handleFlowCreateCommand("create");
        expect(logs.some((l) => l.includes("new-flow-id"))).toBe(true);
    });

    it("échoue bruyamment (exit 1) quand le contrôleur refuse", async () => {
        const errors: string[] = [];
        vi.spyOn(console, "error").mockImplementation((line: string) => errors.push(line));
        runCommandMock.mockResolvedValue({
            ok: false,
            code: "FLOW_CREATE_NOT_VERIFIED",
            message: "non vérifié",
            suggestion: "Relancer flow:list.",
        });
        const handled = await handleFlowCreateCommand("create");
        expect(handled).toBe(true);
        expect(process.exitCode).toBe(1);
        expect(errors.join("\n")).toContain("FLOW_CREATE_NOT_VERIFIED");
    });
});
