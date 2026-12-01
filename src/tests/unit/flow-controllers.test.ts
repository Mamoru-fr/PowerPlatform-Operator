import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AccessToken } from "@azure/identity";

// Mock du repository : aucun appel réseau réel dans ces tests (pattern flow-plan-controller.test.ts).
const getFlowMock = vi.hoisted(() => vi.fn());
const listFlowsMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/flows/repository.js", () => ({
    getFlow: (...args: unknown[]) => getFlowMock(...args),
    listFlows: (...args: unknown[]) => listFlowsMock(...args),
}));

import { runCommand } from "../../application/run.js";
import type { ApplicationContext } from "../../application/context.js";
import type { CommandResult } from "../../application/result.js";
import { OperatorError } from "../../lib/core/errors.js";
import type { FlowListOutput, FlowInspectOutput, FlowGraphOutput } from "../../application/controllers/flows.js";

const FLOW_ID = "a96ba763-2cf7-7e31-cb44-026a8a01cb1e";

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

function minimalClientdata(actionValue: string): string {
    return JSON.stringify({
        properties: {
            connectionReferences: {},
            definition: {
                parameters: {
                    $connections: { "value": {} },
                },
                triggers: { manual: { type: "Request", kind: "Button", inputs: {} } },
                actions: {
                    Compose: {
                        type: "Compose",
                        runAfter: {},
                        inputs: actionValue,
                    },
                },
            },
        },
        schemaVersion: "1.0.0.0",
    });
}

const liveFlow = {
    etag: "W/\"123\"",
    body: { workflowid: FLOW_ID, name: "Flow test", statecode: 0, statuscode: 1, modifiedon: "2026-12-01T10:00:00Z", clientdata: minimalClientdata("@'premier'") },
};

async function run<TOutput, TInput = unknown>(id: string, input: TInput): Promise<CommandResult<TOutput>> {
    return runCommand<TInput, TOutput>(id, input, { context });
}

describe("contrôleurs flow.* READ (offline — mock réseau sur le module repository)", () => {
    beforeEach(() => {
        getFlowMock.mockReset();
        listFlowsMock.mockReset();
        getFlowMock.mockResolvedValue(liveFlow);
        listFlowsMock.mockResolvedValue([
            { workflowid: FLOW_ID, name: "Flow test", statecode: 0, statuscode: 1, modifiedon: "2026-12-01T10:00:00Z", clientdata: "" },
        ]);
    });

    it("flow.list renvoie les flows et leur compte", async () => {
        const result = await run<FlowListOutput>("flow.list", {});
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.count).toBe(1);
            expect(result.data.flows[0]?.name).toBe("Flow test");
        }
    });

    it("flow.list propage un DATAVERSE_NOT_FOUND catalogué (négatif)", async () => {
        listFlowsMock.mockRejectedValue(new OperatorError("DATAVERSE_NOT_FOUND", "Dataverse 404: not found"));
        const result = await run<FlowListOutput>("flow.list", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("DATAVERSE_NOT_FOUND");
            expect(result.suggestion).toBeTruthy();
        }
    });

    it("flow.inspect expose id, name, etag, triggers et actions", async () => {
        const result = await run<FlowInspectOutput>("flow.inspect", { flowId: FLOW_ID });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.id).toBe(FLOW_ID);
            expect(result.data.name).toBe("Flow test");
            expect(result.data.etag).toBe("W/\"123\"");
            expect(result.data.triggers).toEqual(["manual"]);
            expect(result.data.actions[0]).toMatchObject({ name: "Compose", type: "Compose" });
        }
        expect(getFlowMock).toHaveBeenCalledWith(FLOW_ID);
    });

    it("flow.inspect sans flowId est refusé (négatif)", async () => {
        const result = await run<FlowInspectOutput>("flow.inspect", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_ID_MISSING");
        }
    });

    it("flow.inspect remonte le code catalogué d'un flow introuvable (négatif)", async () => {
        getFlowMock.mockRejectedValue(new OperatorError("FLOW_NOT_FOUND", "Dataverse 404: not found"));
        const result = await run<FlowInspectOutput>("flow.inspect", { flowId: "00000000-0000-0000-0000-000000000000" });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_NOT_FOUND");
        }
    });

    it("flow.graph construit le graphe du flow (résumé + nœuds + arêtes)", async () => {
        const result = await run<FlowGraphOutput>("flow.graph", { flowId: FLOW_ID });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.resource.id).toBe(FLOW_ID);
            expect(result.data.summary.triggers).toBe(1);
            expect(result.data.graph.nodes.length).toBeGreaterThan(0);
        }
        expect(getFlowMock).toHaveBeenCalledWith(FLOW_ID);
    });

    it("flow.graph sans flowId est refusé (négatif)", async () => {
        const result = await run<FlowGraphOutput>("flow.graph", {});
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_ID_MISSING");
        }
    });

    it("les flow.* READ sont enregistrés comme contrôleurs réels (plus catalogOnly)", async () => {
        const { getCommandRegistry } = await import("../../application/default-registry.js");
        const registry = getCommandRegistry();
        for (const id of ["flow.list", "flow.inspect", "flow.graph"]) {
            const descriptor = registry.list().find((command) => command.id === id);
            expect(descriptor).toBeDefined();
            expect(descriptor?.help?.catalogOnly).toBe(false);
        }
    });
});
