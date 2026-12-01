import "./write-test-store.js";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { sha256 } from "../../lib/core/hash.js";
import { compileIR } from "../../lib/compiler/build.js";
import type { OperatorIR } from "../../lib/ir/model.js";
import type { ProbeReport } from "../../lib/operations/probe.js";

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

const initialClientdata = (): string => compileIR(ir("avant")).clientdata;

describe("contrôleur compile.probe (WRITE — probe puis rollback dans le même appel)", () => {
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

    it("probe le compiler output puis roule arrière dans le même appel (PASSED_AND_ROLLED_BACK)", async () => {
        const beforeHash = sha256(live.clientdata);
        const result = await runCommand<{ flowId: string; ir: OperatorIR }, ProbeReport>(
            "compile.probe",
            { flowId: FLOW_ID, ir: ir("après") },
            { confirmedWrite: true },
        );
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.status).toBe("PASSED_AND_ROLLED_BACK");
            expect(result.data.writeApplied).toBe(true);
            expect(result.data.liveComparison?.equivalent).toBe(true);
            expect(result.data.rollbackVerified).toBe(true);
            expect(result.data.failure).toBeNull();
        }
        // écrit puis restauration : deux writes, retour à l'état initial bit à bit
        expect(updateClientDataMock).toHaveBeenCalledTimes(2);
        expect(sha256(live.clientdata)).toBe(beforeHash);
    });

    it("sans confirmation : WRITE_CONFIRMATION_REQUIRED, le contrôleur ne s'exécute pas (négatif)", async () => {
        const result = await runCommand("compile.probe", { flowId: FLOW_ID, ir: ir("après") });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("WRITE_CONFIRMATION_REQUIRED");
        }
        expect(getFlowMock).not.toHaveBeenCalled();
        expect(updateClientDataMock).not.toHaveBeenCalled();
    });

    it("sans flowId : FLOW_ID_MISSING (négatif)", async () => {
        const result = await runCommand("compile.probe", { ir: ir("après") }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_ID_MISSING");
        }
    });

    it("sans ir : FLOW_IR_MISSING (négatif)", async () => {
        const result = await runCommand("compile.probe", { flowId: FLOW_ID }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_IR_MISSING");
        }
    });

    it("expectedFlowName par défaut = metadata.name de l'IR ; mismatch → FLOW_IDENTITY_MISMATCH sans écriture (négatif)", async () => {
        live.name = "Autre flow";
        const result = await runCommand("compile.probe", { flowId: FLOW_ID, ir: ir("après") }, { confirmedWrite: true });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.code).toBe("FLOW_IDENTITY_MISMATCH");
        }
        expect(updateClientDataMock).not.toHaveBeenCalled();
    });

    it("compile.probe est enregistré comme contrôleur réel (WRITE, plus catalogOnly)", () => {
        const descriptor = getCommandRegistry().list().find((command) => command.id === "compile.probe");
        expect(descriptor).toBeDefined();
        expect(descriptor?.effect).toBe("WRITE");
        expect(descriptor?.help?.catalogOnly).toBe(false);
        expect(descriptor?.help?.input).toContain("flowId");
    });
});
