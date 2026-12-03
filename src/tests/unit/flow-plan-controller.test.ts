import { describe, expect, it, vi, beforeEach } from "vitest";
import type { OperatorIR } from "../../lib/ir/model.js";

// Mock du repository : aucun appel réseau réel dans ces tests.
const getFlowMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/flows/repository.js", () => ({
    getFlow: (...args: unknown[]) => getFlowMock(...args),
}));

// Mock de l'importer : projection déterministe de l'IR live.
const importFlowToIRMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/ir/importer.js", () => ({
    importFlowToIR: (...args: unknown[]) => importFlowToIRMock(...args),
}));

import { runCommand } from "../../application/run.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { FlowPlanInput, FlowPlanOutput } from "../../application/controllers/flow-plan.js";

function ir(nodes: Array<{ id: string; brick: string; config?: Record<string, unknown> }>): OperatorIR {
    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: "test", name: "Flow test" },
        nodes: nodes.map((n) => ({ ...n, label: n.id, support: "native" as const, risk: "LOW" as const, config: n.config ?? {} })),
        edges: [],
        warnings: [],
        risk: "LOW",
    };
}

const LIVE_IR = ir([
    { id: "trigger:manual", brick: "core.manualTrigger" },
    { id: "actions/keep", brick: "core.compose", config: { value: "gardé" } },
]);

const liveFlow = {
    etag: "W/\"123\"",
    body: { workflowid: "flow-1", name: "Flow test", clientdata: "{}" },
};

describe("contrôleur flow.plan (CommandResult — la chaîne complète)", () => {
    beforeEach(() => {
        getFlowMock.mockReset();
        importFlowToIRMock.mockReset();
        getFlowMock.mockResolvedValue(liveFlow);
        importFlowToIRMock.mockReturnValue(LIVE_IR);
    });

    it("calcule le plan via le registre réel (mock réseau seulement)", async () => {
        const proposed = ir([
            { id: "trigger:manual", brick: "core.manualTrigger" },
            { id: "actions/keep", brick: "core.compose", config: { value: "gardé" } },
            { id: "actions/new", brick: "core.compose", config: { value: "nouveau" } },
        ]);
        const result = await runCommand<FlowPlanInput, FlowPlanOutput>("flow.plan", {
            flowId: "00000000-0000-4000-8000-000000000001",
            proposedIR: proposed,
        });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.added.map((a) => a.id)).toContain("actions/new");
            expect(result.data.removed).toHaveLength(0);
            expect(result.data.flowName).toBe("Flow test");
            expect(result.data.summary).toContain("1 ajoutée");
        }
        // l'importer a bien reçu le clientdata du mock, pas un appel réseau
        expect(importFlowToIRMock).toHaveBeenCalledTimes(1);
    });

    it("rejette proprement un flow introuvable : CommandResult catalogué, pas une exception", async () => {
        // Le vrai client Dataverse lève OperatorError("DATAVERSE_NOT_FOUND") sur un 404.
        getFlowMock.mockRejectedValue(new OperatorError("DATAVERSE_NOT_FOUND", "Dataverse 404: not found"));
        const result = await runCommand<FlowPlanInput, FlowPlanOutput>("flow.plan", {
            flowId: "00000000-0000-4000-8000-000000000001",
            proposedIR: ir([{ id: "trigger:manual", brick: "core.manualTrigger" }]),
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("DATAVERSE_NOT_FOUND");
            expect(result.message.length).toBeGreaterThan(0);
            expect(result.suggestion).toBeTruthy();
        }
    });

    it("n'importe quelle OperatorError du client remonte avec son code catalogué", async () => {
        getFlowMock.mockRejectedValue(new OperatorError("DATAVERSE_ETAG_CONFLICT", "Dataverse 412: etag mismatch"));
        const result = await runCommand<FlowPlanInput, FlowPlanOutput>("flow.plan", {
            flowId: "00000000-0000-4000-8000-000000000001",
            proposedIR: LIVE_IR,
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("DATAVERSE_ETAG_CONFLICT");
        }
    });

    it("l'importer reçoit bien le clientdata du flow live (pas autre chose)", async () => {
        await runCommand<FlowPlanInput, FlowPlanOutput>("flow.plan", {
            flowId: "00000000-0000-4000-8000-000000000001",
            proposedIR: LIVE_IR,
        });
        expect(importFlowToIRMock).toHaveBeenCalledWith(
            "flow-1",
            "Flow test",
            "{}",
        );
    });
});
