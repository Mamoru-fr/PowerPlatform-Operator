import "./write-test-store.js";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { sha256 } from "../../lib/core/hash.js";
import { compileIR } from "../../lib/compiler/build.js";
import type { OperatorIR } from "../../lib/ir/model.js";
import type { PushResult } from "../../lib/flows/code-first.js";

// Mock du repository Dataverse : un état live en mémoire, aucun réseau réel.
const getFlowMock = vi.hoisted(() => vi.fn());
const updateClientDataMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/flows/repository.js", () => ({
    getFlow: (...args: unknown[]) => getFlowMock(...args),
    updateClientData: (...args: unknown[]) => updateClientDataMock(...args),
}));

import { runCommand } from "../../application/run.js";
import { getCommandRegistry } from "../../application/default-registry.js";

const FLOW_ID = "a96ba763-2cf7-7e31-cb44-026a8a01cb1e";
const OTHER_FLOW_ID = "b96ba763-2cf7-7e31-cb44-026a8a01cb1e";

function ir(value: string, name = "Flow test"): OperatorIR {
    return {
        version: 1,
        kind: "workflow",
        metadata: { sourceId: "test", name },
        nodes: [
            { id: "trigger:manual", brick: "core.manualTrigger", label: "trigger:manual", support: "native", risk: "LOW", config: {} },
            { id: "actions/demo", brick: "core.compose", label: "actions/demo", support: "native", risk: "LOW", config: { value } },
        ],
        edges: [{ from: "trigger:manual", to: "actions/demo", kind: "control", statuses: ["Fired"] }],
        warnings: [],
        risk: "LOW",
    };
}

// Le live contient l'IR avec le compose « avant » — l'état initial de la boucle.
const initialClientdata = (): string => compileIR(ir("avant")).clientdata;

describe("contrôleurs flow.apply / flow.rollback (WRITE — la chaîne policy → service)", () => {
    let live: { name: string; clientdata: string };

    beforeEach(() => {
        live = { name: "Flow test", clientdata: initialClientdata() };
        getFlowMock.mockReset();
        updateClientDataMock.mockReset();
        getFlowMock.mockImplementation(async () => ({
            etag: 'W/"1"',
            body: { workflowid: FLOW_ID, name: live.name, clientdata: live.clientdata },
        }));
        updateClientDataMock.mockImplementation(async (_flowId: string, clientdata: string) => {
            live.clientdata = clientdata;
        });
    });

    it("flow.apply applique l'IR édité (write + read-back équivalent, status PUSHED)", async () => {
        const result = await runCommand<{ flowId: string; ir: OperatorIR }, PushResult>(
            "flow.apply",
            { flowId: FLOW_ID, ir: ir("après") },
            { confirmedWrite: true },
        );
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.status).toBe("PUSHED");
            expect(result.data.writeApplied).toBe(true);
            expect(result.data.liveComparison.equivalent).toBe(true);
            expect(result.data.failure).toBeNull();
        }
        // le live mocké a bien reçu le clientdata compilé de l'IR « après »
        expect(live.clientdata).not.toBe(initialClientdata());
        expect(updateClientDataMock).toHaveBeenCalledTimes(1);
    });

    it("flow.apply sans confirmation : WRITE_CONFIRMATION_REQUIRED, le contrôleur ne s'exécute pas", async () => {
        const result = await runCommand("flow.apply", { flowId: FLOW_ID, ir: ir("après") });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("WRITE_CONFIRMATION_REQUIRED");
        }
        expect(getFlowMock).not.toHaveBeenCalled();
        expect(updateClientDataMock).not.toHaveBeenCalled();
    });

    it("flow.apply sans flowId : FLOW_ID_MISSING (négatif)", async () => {
        const result = await runCommand("flow.apply", { ir: ir("après") }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_ID_MISSING");
        }
    });

    it("flow.apply sans ir : FLOW_IR_MISSING (négatif)", async () => {
        const result = await runCommand("flow.apply", { flowId: FLOW_ID }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_IR_MISSING");
        }
    });

    it("flow.apply avec un ir qui n'est pas un IR : FLOW_IR_INVALID (négatif)", async () => {
        const result = await runCommand("flow.apply", { flowId: FLOW_ID, ir: "pas-un-ir" }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_IR_INVALID");
        }
    });

    it("flow.apply avec un IR non compilable : COMPILE_NOT_COMPILABLE, rien n'est écrit (négatif)", async () => {
        const invalid = ir("après");
        invalid.nodes.push({
            id: "trigger:second", brick: "core.manualTrigger", label: "trigger:second",
            support: "native", risk: "LOW", config: {},
        });
        const result = await runCommand("flow.apply", { flowId: FLOW_ID, ir: invalid }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("COMPILE_NOT_COMPILABLE");
            expect(result.suggestion).toBeTruthy();
            const issues = (result.details?.issues ?? []) as Array<{ code: string }>;
            expect(issues.map((issue) => issue.code)).toContain("TRIGGER_COUNT");
        }
        expect(updateClientDataMock).not.toHaveBeenCalled();
        expect(live.clientdata).toBe(initialClientdata());
    });

    it("flow.apply sur un flow au nom différent : FLOW_IDENTITY_MISMATCH, rien n'est écrit (négatif)", async () => {
        const result = await runCommand("flow.apply", { flowId: FLOW_ID, ir: ir("après", "Autre nom") }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_IDENTITY_MISMATCH");
        }
        expect(updateClientDataMock).not.toHaveBeenCalled();
    });

    it("flow.rollback annule le push le plus récent et restaure l'état d'origine bit à bit", async () => {
        const beforeHash = sha256(live.clientdata);
        const applied = await runCommand("flow.apply", { flowId: FLOW_ID, ir: ir("après") }, { confirmedWrite: true });
        expect(applied.ok).toBe(true);
        expect(sha256(live.clientdata)).not.toBe(beforeHash);

        const rolledBack = await runCommand<{ flowId: string }, PushResult>(
            "flow.rollback",
            { flowId: FLOW_ID },
            { confirmedWrite: true },
        );
        expect(rolledBack.ok).toBe(true);
        if (rolledBack.ok) {
            expect(rolledBack.data.status).toBe("ROLLED_BACK");
            expect(rolledBack.data.liveComparison.equivalent).toBe(true);
        }
        // preuve du retour à l'état initial : hash identique au bit près
        expect(sha256(live.clientdata)).toBe(beforeHash);
    });

    it("flow.rollback sans confirmation : WRITE_CONFIRMATION_REQUIRED (négatif)", async () => {
        const result = await runCommand("flow.rollback", { flowId: FLOW_ID });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("WRITE_CONFIRMATION_REQUIRED");
        }
        expect(getFlowMock).not.toHaveBeenCalled();
    });

    it("flow.rollback sans flowId : FLOW_ID_MISSING (négatif)", async () => {
        const result = await runCommand("flow.rollback", {}, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_ID_MISSING");
        }
    });

    it("flow.rollback sans enregistrement de push : FLOW_ROLLBACK_RECORD_MISSING (négatif)", async () => {
        const result = await runCommand("flow.rollback", { flowId: OTHER_FLOW_ID }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_ROLLBACK_RECORD_MISSING");
        }
    });

    it("flow.apply et flow.rollback sont enregistrés comme contrôleurs réels (plus catalogOnly)", () => {
        const registry = getCommandRegistry();
        for (const id of ["flow.apply", "flow.rollback"]) {
            const descriptor = registry.list().find((command) => command.id === id);
            expect(descriptor).toBeDefined();
            expect(descriptor?.effect).toBe("WRITE");
            expect(descriptor?.help?.catalogOnly).toBe(false);
            expect(descriptor?.help?.input).toContain("flowId");
        }
    });
});
